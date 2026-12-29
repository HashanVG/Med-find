-- Run after 001_delivery_orders.sql and 002_pharmacy_messaging.sql.
begin;
alter table public.delivery_orders
  add column if not exists status text not null default 'placed'
    check (status in ('placed','confirmed','dispatched','delivered','received')),
  add column if not exists pharmacy_user_id uuid;

alter table public.messages
  add column if not exists order_number bigint references public.delivery_orders(order_number),
  add column if not exists order_event text;
create unique index if not exists mf_unique_order_event on public.messages(order_number,order_event)
  where order_event is not null;
create index if not exists mf_order_messages on public.messages(order_number,created_at desc)
  where order_number is not null;

-- Only the order trigger can set order_event.
revoke insert on public.messages from public,anon,authenticated;
grant insert(sender_id,receiver_id,request_id,content,photo_path,order_number) on public.messages to authenticated;
create or replace function public.mf_validate_message()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.order_event is not null then
    if pg_trigger_depth() < 2 then raise exception 'Invalid order event'; end if;
    return new;
  end if;
  if new.order_number is not null and (new.request_id is not null or not exists (
    select 1 from public.delivery_orders o
    where o.order_number=new.order_number and
      ((o.customer_id=new.sender_id and o.pharmacy_user_id=new.receiver_id)
       or (o.customer_id=new.receiver_id and o.pharmacy_user_id=new.sender_id))
  )) then raise exception 'Invalid order participants'; end if;
  if new.sender_id is distinct from auth.uid() or not public.mf_chat_allowed(new.receiver_id)
    then raise exception 'Messaging is unavailable for this pharmacy.'; end if;
  if new.request_id is not null and not exists (
    select 1 from public.medicine_requests r where r.id=new.request_id
    and r.customer_id in (new.sender_id,new.receiver_id)
  ) then raise exception 'Invalid medicine request.'; end if;
  -- A direct conversation must be initiated by a customer.
  if new.order_number is null and new.request_id is null and exists (select 1 from public.pharmacies where user_id=new.sender_id)
    and not exists (select 1 from public.messages where sender_id=new.receiver_id
      and receiver_id=new.sender_id and request_id is null and order_number is null)
    then raise exception 'The customer must start this conversation.'; end if;
  if new.photo_path is not null and (
    split_part(new.photo_path,'/',1) <> new.sender_id::text or
    split_part(new.photo_path,'/',2) <> new.receiver_id::text or
    not exists (select 1 from storage.objects where bucket_id='mf-chat-photos' and name=new.photo_path)
  ) then raise exception 'Invalid photo.'; end if;
  new.content := trim(coalesce(new.content,''));
  if (new.content='' and new.photo_path is null) or length(new.content)>2000
    then raise exception 'Enter a message or attach a photo.'; end if;
  new.created_at := now();
  new.read_at := null;
  return new;
end;
$$;

create or replace function public.mf_order_owner()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  select user_id into new.pharmacy_user_id from public.pharmacies where id::text=new.pharmacy_id;
  if new.pharmacy_user_id is null then raise exception 'Missing pharmacy owner'; end if;
  return new;
end;
$$;
drop trigger if exists mf_order_owner on public.delivery_orders;
create trigger mf_order_owner before insert on public.delivery_orders
for each row execute function public.mf_order_owner();

create or replace function public.mf_post_order_event()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  buyer_event boolean := new.status in ('placed','received');
begin
  insert into public.messages(sender_id,receiver_id,order_number,order_event,content,created_at,read_at)
  values (
    case when buyer_event then new.customer_id else new.pharmacy_user_id end,
    case when buyer_event then new.pharmacy_user_id else new.customer_id end,
    new.order_number,new.status,
    case new.status
      when 'placed' then 'Order placed'
      when 'confirmed' then 'Order confirmed'
      when 'dispatched' then 'Out for delivery'
      when 'delivered' then 'Order delivered'
      when 'received' then 'Order received'
    end,
    case when new.status='placed' then new.created_at else clock_timestamp() end,
    case when tg_op='UPDATE' and new.status='placed' then now() end
  ) on conflict (order_number,order_event) where order_event is not null do nothing;
  return new;
end;
$$;
drop trigger if exists mf_post_order_event on public.delivery_orders;
create trigger mf_post_order_event after insert or update of status on public.delivery_orders
for each row execute function public.mf_post_order_event();

-- Seed historical chats without sending new unread alerts or touching inventory.
update public.delivery_orders o set pharmacy_user_id=p.user_id,status='placed'
from public.pharmacies p where o.pharmacy_id=p.id::text and p.user_id is not null
and o.pharmacy_user_id is null and o.status='placed'
and exists (select 1 from public.users u where u.id=o.customer_id);

create or replace function public.mf_advance_order(p_order bigint,p_status text)
returns text language plpgsql security definer set search_path='' as $$
declare
  o public.delivery_orders%rowtype;
  actor uuid := auth.uid();
begin
  select * into o from public.delivery_orders where order_number=p_order for update;
  if actor is null or not found or o.pharmacy_user_id is null or p_status is null then
    raise exception 'Order unavailable';
  end if;
  if actor=o.customer_id and o.status='delivered' and p_status='received' then
    null;
  elsif actor=o.pharmacy_user_id and exists (
    select 1 from public.pharmacies where id::text=o.pharmacy_id and user_id=actor
  ) and (o.status,p_status) in (('placed','confirmed'),('confirmed','dispatched'),('dispatched','delivered')) then
    null;
  else
    raise exception 'Order action unavailable. Refresh your orders.';
  end if;
  update public.delivery_orders set status=p_status where order_number=p_order;
  return p_status;
end;
$$;

create or replace function public.mf_inbox_v2()
returns table(peer_id uuid, peer_name text, request_key text, preview text,
  sent_at timestamptz, mine boolean, unread bigint, avatar text, order_no bigint)
language sql stable security definer set search_path = '' as $$
  with mine_only as (
    select m.*, case when m.sender_id=auth.uid() then m.receiver_id else m.sender_id end as peer
    from public.messages m where auth.uid() in (m.sender_id,m.receiver_id)
  ), threads as (
    select m.*,row_number() over w as rn,
      count(*) filter(where m.receiver_id=auth.uid() and m.read_at is null)
        over(partition by m.peer,m.request_id,m.order_number) as pending
    from mine_only m window w as (partition by m.peer,m.request_id,m.order_number order by m.created_at desc,m.id desc)
  )
  select t.peer,coalesce(p.name,u.full_name,'User')::text,t.request_id::text,
    coalesce(nullif(t.content,''),'Photo')::text,t.created_at::timestamptz,
    t.sender_id=auth.uid(),t.pending,u.avatar_url::text,t.order_number
  from threads t join public.users u on u.id=t.peer
  left join public.pharmacies p on p.user_id=t.peer
  where t.rn=1 order by t.created_at desc
$$;

revoke all on function public.mf_advance_order(bigint,text), public.mf_inbox_v2() from public,anon;
grant execute on function public.mf_advance_order(bigint,text), public.mf_inbox_v2() to authenticated;
notify pgrst, 'reload schema';
commit;
