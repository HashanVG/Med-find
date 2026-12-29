-- Run once in Supabase SQL Editor before using the new app.
-- Existing pharmacies opt in on first migration. Re-running preserves later edits.
begin;
alter table public.pharmacies add column if not exists delivery_enabled boolean not null default true;
alter table public.pharmacies alter column delivery_enabled set default false;

create table if not exists public.delivery_orders (
  order_number bigint generated always as identity (start with 10001) primary key,
  created_at timestamptz not null default now(),
  customer_id uuid not null,
  pharmacy_id text not null,
  pharmacy_name text not null,
  recipient text not null,
  phone text not null,
  address text not null,
  items jsonb not null,
  subtotal numeric(14,2) not null check (subtotal > 0),
  delivery_fee numeric(10,2) not null default 250 check (delivery_fee = 250),
  total numeric(14,2) generated always as (subtotal + delivery_fee) stored,
  payment_method text not null check (payment_method in ('demo_card','demo_wallet')),
  checkout_key text not null,
  unique (customer_id, checkout_key)
);
create index if not exists delivery_orders_store_idx on public.delivery_orders(pharmacy_id, created_at desc);
create index if not exists delivery_orders_buyer_idx on public.delivery_orders(customer_id, created_at desc);
alter table public.delivery_orders enable row level security;
revoke all on public.delivery_orders from public, anon, authenticated;
grant select on public.delivery_orders to authenticated;
drop policy if exists delivery_order_read on public.delivery_orders;
create policy delivery_order_read on public.delivery_orders for select to authenticated
using (customer_id = (select auth.uid()) or exists (
  select 1 from public.pharmacies p
  where p.id::text = delivery_orders.pharmacy_id and p.user_id = (select auth.uid())
));

-- Only the server can create an order. No real payment or card data.
create or replace function public.place_delivery_order(
  p_pharmacy text, p_recipient text, p_phone text, p_address text,
  p_items jsonb, p_payment text, p_checkout_key text
) returns bigint language plpgsql security definer set search_path = '' as $$
declare
  buyer uuid := auth.uid();
  shop public.pharmacies%rowtype;
  product public.inventory%rowtype;
  line jsonb;
  lines jsonb := '[]';
  qty integer;
  amount numeric := 0;
  num bigint;
begin
  if buyer is null or not exists (
    select 1 from public.users where id = buyer and role = 'customer'
  ) then raise exception 'Sign in as a customer.'; end if;
  if coalesce(length(p_checkout_key),0) not between 8 and 100 or
     coalesce(length(trim(p_recipient)),0) not between 2 and 100 or
     coalesce(length(trim(p_address)),0) not between 5 and 400 or
     coalesce(p_phone,'') !~ '^[+]?[0-9]{9,15}$' or
     coalesce(p_payment,'') not in ('demo_card','demo_wallet')
  then raise exception 'Check delivery and payment details.'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or
     jsonb_array_length(p_items) not between 1 and 100
  then raise exception 'Select 1 to 100 medicines.'; end if;

  -- Serialize retries of the same checkout, including double taps.
  perform pg_advisory_xact_lock(hashtextextended(buyer::text || p_checkout_key,0));
  select order_number into num from public.delivery_orders
    where customer_id = buyer and checkout_key = p_checkout_key;
  if found then return num; end if;

  select * into shop from public.pharmacies
    where id::text = p_pharmacy and is_approved and delivery_enabled for share;
  if not found then raise exception 'This pharmacy is unavailable for delivery.'; end if;
  if (select count(distinct x->>'id') from jsonb_array_elements(p_items) x) <> jsonb_array_length(p_items)
  then raise exception 'Invalid or duplicate medicine.'; end if;

  for line in select x from jsonb_array_elements(p_items) x order by x->>'id' loop
    if coalesce(line->>'qty','') !~ '^[1-9][0-9]{0,8}$' then raise exception 'Invalid quantity.'; end if;
    qty := (line->>'qty')::integer;
    select * into product from public.inventory
      where id::text = line->>'id' and pharmacy_id = shop.id for update;
    if not found or coalesce(product.stock,0) < qty then
      raise exception 'Stock changed. Refresh the medicines and review quantities.';
    end if;
    if coalesce(product.price,0) <= 0 or round(product.price::numeric,2) is distinct from (line->>'price')::numeric then
      raise exception 'Price changed. Refresh the medicines and check your total.';
    end if;
    amount := amount + round(product.price::numeric,2) * qty;
    lines := lines || jsonb_build_array(jsonb_build_object(
      'id',product.id,'name',concat_ws(' · ',product.name,nullif(product.milligrams::text,''),nullif(product.company,'')),
      'price',round(product.price::numeric,2),'qty',qty));
    update public.inventory set stock = stock - qty where id = product.id;
  end loop;
  insert into public.delivery_orders(customer_id, pharmacy_id, pharmacy_name, recipient,
    phone, address, items, subtotal, payment_method, checkout_key)
  values (buyer, shop.id::text, shop.name, trim(p_recipient), p_phone, trim(p_address),
    lines, amount, p_payment, p_checkout_key) returning order_number into num;
  return num;
end;
$$;
revoke all on function public.place_delivery_order(text,text,text,text,jsonb,text,text) from public, anon;
grant execute on function public.place_delivery_order(text,text,text,text,jsonb,text,text) to authenticated;
notify pgrst, 'reload schema';
commit;
