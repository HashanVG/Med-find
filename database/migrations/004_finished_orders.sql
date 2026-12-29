-- Run after 003_order_chat.sql. Keep the shared order and its messages intact.
begin;
alter table public.delivery_orders
  add column if not exists customer_hidden boolean not null default false;

create or replace function public.mf_hide_finished_order(p_order bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.delivery_orders
  set customer_hidden = true
  where order_number = p_order and customer_id = auth.uid() and status = 'received';
  if not found then
    raise exception 'Finished order unavailable';
  end if;
end;
$$;
revoke all on function public.mf_hide_finished_order(bigint) from public, anon;
grant execute on function public.mf_hide_finished_order(bigint) to authenticated;
commit;
