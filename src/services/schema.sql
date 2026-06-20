-- Medi Finder Database Schema

-- Enable PostGIS extension for location tracking
create extension if not exists postgis;

-- Custom types
create type user_role as enum ('customer', 'pharmacy', 'admin');
create type order_status as enum ('pending', 'accepted', 'rejected', 'completed', 'cancelled');
create type request_status as enum ('open', 'fulfilled', 'closed');

-- 1. Users Table (Extends Supabase Auth Users)
create table public.users (
  id uuid references auth.users on delete cascade primary key,
  role user_role default 'customer',
  full_name text not null,
  phone text,
  avatar_url text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 2. Pharmacies Table
create table public.pharmacies (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references public.users on delete cascade,
  name text not null,
  owner_nic text,
  address text,
  location geography(point),
  license_number text,
  license_file_url text,
  is_approved boolean default false,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 3. Medicines Table (Master list)
create table public.medicines (
  id uuid default gen_random_uuid() primary key,
  name text not null,
  generic_name text,
  description text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 4. Inventory Table
create table public.inventory (
  id uuid default gen_random_uuid() primary key,
  pharmacy_id uuid references public.pharmacies on delete cascade,
  medicine_id uuid references public.medicines on delete cascade,
  quantity integer default 0 not null,
  price decimal(10,2) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null,
  unique (pharmacy_id, medicine_id)
);

-- 5. Prescriptions Table
create table public.prescriptions (
  id uuid default gen_random_uuid() primary key,
  customer_id uuid references public.users on delete cascade,
  file_url text not null,
  status text default 'pending',
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 6. Medicine Requests Table (When customer cannot find medicine)
create table public.medicine_requests (
  id uuid default gen_random_uuid() primary key,
  customer_id uuid references public.users on delete cascade,
  medicine_name text not null,
  description text,
  prescription_id uuid references public.prescriptions on delete set null,
  status request_status default 'open',
  location geography(point),
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 7. Request Responses Table (Pharmacies responding to requests)
create table public.request_responses (
  id uuid default gen_random_uuid() primary key,
  request_id uuid references public.medicine_requests on delete cascade,
  pharmacy_id uuid references public.pharmacies on delete cascade,
  price decimal(10,2),
  notes text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 8. Orders Table
create table public.orders (
  id uuid default gen_random_uuid() primary key,
  customer_id uuid references public.users on delete cascade,
  pharmacy_id uuid references public.pharmacies on delete cascade,
  total_amount decimal(10,2) not null,
  status order_status default 'pending',
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 9. Order Items Table
create table public.order_items (
  id uuid default gen_random_uuid() primary key,
  order_id uuid references public.orders on delete cascade,
  medicine_id uuid references public.medicines on delete cascade,
  quantity integer not null,
  price decimal(10,2) not null
);

-- Row Level Security (RLS) Policies

-- Users
alter table public.users enable row level security;
create policy "Users can view their own profile" on public.users for select using (auth.uid() = id);
create policy "Users can update their own profile" on public.users for update using (auth.uid() = id);
create policy "Admins can view all users" on public.users for select using (
  exists (select 1 from public.users where id = auth.uid() and role = 'admin')
);

-- Pharmacies
alter table public.pharmacies enable row level security;
create policy "Anyone can view approved pharmacies" on public.pharmacies for select using (is_approved = true);
create policy "Pharmacy owners can view/edit their pharmacy" on public.pharmacies for all using (user_id = auth.uid());
create policy "Admins can do everything on pharmacies" on public.pharmacies for all using (
  exists (select 1 from public.users where id = auth.uid() and role = 'admin')
);

-- Medicines
alter table public.medicines enable row level security;
create policy "Anyone can view medicines" on public.medicines for select using (true);
create policy "Admins can manage medicines" on public.medicines for all using (
  exists (select 1 from public.users where id = auth.uid() and role = 'admin')
);

-- Inventory
alter table public.inventory enable row level security;
create policy "Anyone can view inventory" on public.inventory for select using (true);
create policy "Pharmacies can manage their inventory" on public.inventory for all using (
  pharmacy_id in (select id from public.pharmacies where user_id = auth.uid())
);

-- Prescriptions
alter table public.prescriptions enable row level security;
create policy "Customers can view their prescriptions" on public.prescriptions for select using (customer_id = auth.uid());
create policy "Customers can insert their prescriptions" on public.prescriptions for insert with check (customer_id = auth.uid());
create policy "Pharmacies can view prescriptions linked to requests/orders" on public.prescriptions for select using (
  id in (select prescription_id from public.medicine_requests where status = 'open') OR
  id in (select request_id from public.request_responses where pharmacy_id in (select id from public.pharmacies where user_id = auth.uid()))
);

-- Medicine Requests
alter table public.medicine_requests enable row level security;
create policy "Customers can view their requests" on public.medicine_requests for select using (customer_id = auth.uid());
create policy "Customers can insert requests" on public.medicine_requests for insert with check (customer_id = auth.uid());
create policy "Pharmacies can view open requests" on public.medicine_requests for select using (status = 'open');

-- Request Responses
alter table public.request_responses enable row level security;
create policy "Customers can view responses to their requests" on public.request_responses for select using (
  request_id in (select id from public.medicine_requests where customer_id = auth.uid())
);
create policy "Pharmacies can manage their responses" on public.request_responses for all using (
  pharmacy_id in (select id from public.pharmacies where user_id = auth.uid())
);

-- Orders
alter table public.orders enable row level security;
create policy "Customers can view their orders" on public.orders for select using (customer_id = auth.uid());
create policy "Customers can insert orders" on public.orders for insert with check (customer_id = auth.uid());
create policy "Pharmacies can view their orders" on public.orders for select using (
  pharmacy_id in (select id from public.pharmacies where user_id = auth.uid())
);
create policy "Pharmacies can update their order status" on public.orders for update using (
  pharmacy_id in (select id from public.pharmacies where user_id = auth.uid())
);

-- Order Items
alter table public.order_items enable row level security;
create policy "Customers can view their order items" on public.order_items for select using (
  order_id in (select id from public.orders where customer_id = auth.uid())
);
create policy "Customers can insert order items" on public.order_items for insert with check (
  order_id in (select id from public.orders where customer_id = auth.uid())
);
create policy "Pharmacies can view their order items" on public.order_items for select using (
  order_id in (select id from public.orders where pharmacy_id in (select id from public.pharmacies where user_id = auth.uid()))
);

-- Realtime Configuration
alter publication supabase_realtime add table public.medicine_requests;
alter publication supabase_realtime add table public.request_responses;
alter publication supabase_realtime add table public.orders;

-- Triggers for updated_at
create or replace function update_updated_at_column()
returns trigger as $$
begin
    new.updated_at = now();
    return new;
end;
$$ language plpgsql;

create trigger update_inventory_modtime
before update on public.inventory
for each row execute procedure update_updated_at_column();

-- Storage Buckets for Uploads
insert into storage.buckets (id, name, public, file_size_limit) values ('licenses', 'licenses', true, 10485760);

create policy "Public Access Licenses" on storage.objects for select using (bucket_id = 'licenses');

create policy "Authenticated uploads Licenses" on storage.objects for insert with check (
  bucket_id = 'licenses' and auth.role() = 'authenticated'
);
