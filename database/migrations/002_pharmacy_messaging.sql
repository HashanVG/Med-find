-- Run in Supabase SQL Editor. Requires the existing users, pharmacies,
-- medicine_requests and messages tables. Re-running preserves opt-out choices.
begin;
alter table public.pharmacies add column if not exists messaging_enabled boolean not null default true;
alter table public.pharmacies alter column messaging_enabled set default false;

-- Registration never opts a pharmacy in. Only its owner may change this setting in the app.
create or replace function public.mf_messaging_preference()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.messaging_enabled := false;
  elsif new.messaging_enabled is distinct from old.messaging_enabled
    and current_user in ('authenticated','anon')
    and (auth.uid() is null or old.user_id is distinct from auth.uid() or new.user_id is distinct from old.user_id)
  then raise exception 'Only the pharmacy owner can change messaging.'; end if;
  return new;
end;
$$;
drop trigger if exists mf_preference on public.pharmacies;
create trigger mf_preference before insert or update of messaging_enabled on public.pharmacies
for each row execute function public.mf_messaging_preference();

alter table public.messages alter column request_id drop not null;
alter table public.messages add column if not exists photo_path text;
-- Pre-migration history has no unread information. Start the badge with new messages.
alter table public.messages add column if not exists read_at timestamptz default now();
alter table public.messages alter column read_at drop default;
create index if not exists mf_messages_incoming on public.messages(receiver_id,created_at desc);
create index if not exists mf_messages_outgoing on public.messages(sender_id,created_at desc);
create unique index if not exists mf_photo_once on public.messages(photo_path) where photo_path is not null;

-- Never expose chat attachments through a public URL.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('mf-chat-photos','mf-chat-photos',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=false,file_size_limit=5242880,allowed_mime_types=excluded.allowed_mime_types;

create or replace function public.mf_chat_allowed(peer uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.pharmacies p
    join public.users c on c.role = 'customer'
    where p.messaging_enabled and p.is_approved and c.id <> p.user_id
    and ((c.id=auth.uid() and p.user_id=peer) or (c.id=peer and p.user_id=auth.uid()))
  )
$$;
revoke all on function public.mf_chat_allowed(uuid) from public, anon;
grant execute on function public.mf_chat_allowed(uuid) to authenticated;

create or replace function public.mf_validate_message()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.sender_id is distinct from auth.uid() or not public.mf_chat_allowed(new.receiver_id)
    then raise exception 'Messaging is unavailable for this pharmacy.'; end if;
  if new.request_id is not null and not exists (
    select 1 from public.medicine_requests r where r.id=new.request_id
    and r.customer_id in (new.sender_id,new.receiver_id)
  ) then raise exception 'Invalid medicine request.'; end if;
  -- A direct conversation must be initiated by a customer.
  if new.request_id is null and exists (select 1 from public.pharmacies where user_id=new.sender_id)
    and not exists (select 1 from public.messages where sender_id=new.receiver_id
      and receiver_id=new.sender_id and request_id is null)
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
drop trigger if exists mf_check_message on public.messages;
create trigger mf_check_message before insert on public.messages
for each row execute function public.mf_validate_message();

alter table public.messages enable row level security;
revoke all on public.messages from anon, public, authenticated;
grant select, insert on public.messages to authenticated;
drop policy if exists mf_participants_only on public.messages;
create policy mf_participants_only on public.messages as restrictive for select
using (auth.uid() in (sender_id,receiver_id));
drop policy if exists mf_chat_read on public.messages;
create policy mf_chat_read on public.messages for select to authenticated
using (auth.uid() in (sender_id,receiver_id));
drop policy if exists mf_chat_insert on public.messages;
create policy mf_chat_insert on public.messages for insert to authenticated
with check (auth.uid()=sender_id);

-- Limit existing broad Storage policies too. Paths are sender/receiver/file.
create or replace function public.mf_can_read_photo(path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.messages m where m.photo_path=path
    and auth.uid() in (m.sender_id,m.receiver_id))
$$;
drop policy if exists mf_photo_guard on storage.objects;
create policy mf_photo_guard on storage.objects as restrictive for select using (
  bucket_id <> 'mf-chat-photos' or public.mf_can_read_photo(name)
);
drop policy if exists mf_photo_read on storage.objects;
create policy mf_photo_read on storage.objects for select to authenticated
using (bucket_id='mf-chat-photos');
drop policy if exists mf_photo_upload on storage.objects;
create policy mf_photo_upload on storage.objects for insert to authenticated with check (
  bucket_id='mf-chat-photos' and split_part(name,'/',1)=auth.uid()::text
  and case when bucket_id='mf-chat-photos' then public.mf_chat_allowed(split_part(name,'/',2)::uuid) else false end
);
drop policy if exists mf_photo_owner on storage.objects;
create policy mf_photo_owner on storage.objects as restrictive for insert
with check (bucket_id <> 'mf-chat-photos' or split_part(name,'/',1)=auth.uid()::text);
drop policy if exists mf_photo_immutable on storage.objects;
create policy mf_photo_immutable on storage.objects as restrictive for update
using (bucket_id <> 'mf-chat-photos') with check (bucket_id <> 'mf-chat-photos');
drop policy if exists mf_photo_keep on storage.objects;
create policy mf_photo_keep on storage.objects as restrictive for delete using (bucket_id <> 'mf-chat-photos');

create or replace function public.mf_mark_read(message_ids text[])
returns void language sql security definer set search_path = '' as $$
  update public.messages set read_at=now()
  where receiver_id=auth.uid() and read_at is null and id::text=any(message_ids)
$$;

create or replace function public.mf_inbox()
returns table(peer_id uuid, peer_name text, request_key text, preview text,
  sent_at timestamptz, mine boolean, unread bigint, avatar text)
language sql stable security definer set search_path = '' as $$
  with mine_only as (
    select m.*, case when m.sender_id=auth.uid() then m.receiver_id else m.sender_id end as peer
    from public.messages m where auth.uid() in (m.sender_id,m.receiver_id)
  ), threads as (
    select m.*,row_number() over w as rn,
      count(*) filter(where m.receiver_id=auth.uid() and m.read_at is null)
        over(partition by m.peer,m.request_id) as pending
    from mine_only m window w as (partition by m.peer,m.request_id order by m.created_at desc,m.id desc)
  )
  select t.peer,coalesce(p.name,u.full_name,'User')::text,t.request_id::text,
    coalesce(nullif(t.content,''),'Photo')::text,t.created_at::timestamptz,
    t.sender_id=auth.uid(),t.pending,u.avatar_url::text
  from threads t join public.users u on u.id=t.peer
  left join public.pharmacies p on p.user_id=t.peer
  where t.rn=1 order by t.created_at desc
$$;
revoke all on function public.mf_inbox(), public.mf_mark_read(text[]) from public, anon;
grant execute on function public.mf_inbox(), public.mf_mark_read(text[]) to authenticated;
notify pgrst, 'reload schema';
commit;
