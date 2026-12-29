-- Medi Finder Simplified Database Schema

-- Enable extensions
create extension if not exists postgis;
create extension if not exists "uuid-ossp";

-- Custom Types
drop type if exists user_role cascade;
create type user_role as enum ('customer', 'pharmacy', 'admin');

-- 1. Users Table
create table public.users (
  id uuid references auth.users on delete cascade primary key,
  role user_role not null default 'customer',
  full_name text not null,
  email text,
  phone text,
  avatar_url text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 2. Pharmacies Table
create table public.pharmacies (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references public.users on delete cascade not null,
  name text not null,
  owner_nic text not null,
  address text,
  location geography(point),
  license_number text,
  license_file_url text,
  is_approved boolean default false,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 3. Medicine Requests Table
create table public.medicine_requests (
  id uuid default gen_random_uuid() primary key,
  customer_id uuid references public.users on delete cascade not null,
  prescription_url text not null,
  notes text,
  status text not null default 'pending', -- pending, accepted, completed, cancelled
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 4. Quotes Table
create table public.quotes (
  id uuid default gen_random_uuid() primary key,
  request_id uuid references public.medicine_requests on delete cascade not null,
  pharmacy_id uuid references public.pharmacies on delete cascade not null,
  total_price numeric not null,
  notes text,
  status text not null default 'pending', -- pending, accepted, rejected
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- --------------------------------------------------------
-- STORAGE BUCKETS (avatars and licenses)
-- --------------------------------------------------------
insert into storage.buckets (id, name, public) 
values ('avatars', 'avatars', true) 
on conflict (id) do nothing;

insert into storage.buckets (id, name, public) 
values ('licenses', 'licenses', true) 
on conflict (id) do nothing;

insert into storage.buckets (id, name, public) 
values ('prescriptions', 'prescriptions', true) 
on conflict (id) do nothing;

-- Storage Policies: Avatars
create policy "Avatar images are publicly accessible." on storage.objects for select using (bucket_id = 'avatars');
create policy "Anyone can upload an avatar." on storage.objects for insert with check (bucket_id = 'avatars');
create policy "Anyone can update their avatar." on storage.objects for update using (bucket_id = 'avatars');

-- Storage Policies: Licenses
create policy "Licenses are publicly accessible." on storage.objects for select using (bucket_id = 'licenses');
create policy "Anyone can upload a license." on storage.objects for insert with check (bucket_id = 'licenses');

-- Storage Policies: Prescriptions
create policy "Prescriptions are publicly accessible." on storage.objects for select using (bucket_id = 'prescriptions');
create policy "Anyone can upload a prescription." on storage.objects for insert with check (bucket_id = 'prescriptions');

-- --------------------------------------------------------
-- ROW LEVEL SECURITY (RLS) POLICIES
-- --------------------------------------------------------

-- Enable RLS
alter table public.users enable row level security;
alter table public.pharmacies enable row level security;

-- 1. Users Policies
create policy "Users can view their own profile" on public.users for select using (auth.uid() = id);
create policy "Users can insert their own profile" on public.users for insert with check (auth.uid() = id);
create policy "Users can update their own profile" on public.users for update using (auth.uid() = id);
create policy "Anyone can view pharmacy profiles" on public.users for select using (role = 'pharmacy');

-- 2. Pharmacies Policies
create policy "Anyone can view approved pharmacies" on public.pharmacies for select using (is_approved = true);
create policy "Pharmacy owners can view their own unapproved pharmacy" on public.pharmacies for select using (user_id = auth.uid());
create policy "Pharmacy owners can insert their pharmacy" on public.pharmacies for insert with check (user_id = auth.uid());
create policy "Pharmacy owners can update their pharmacy" on public.pharmacies for update using (user_id = auth.uid());
create policy "Pharmacy owners can delete their pharmacy" on public.pharmacies for delete using (user_id = auth.uid());

-- 3. Medicine Requests Policies
alter table public.medicine_requests enable row level security;
create policy "Customers can view their own requests" on public.medicine_requests for select using (customer_id = auth.uid());
create policy "Approved pharmacies can view pending requests" on public.medicine_requests for select using (
  exists (select 1 from public.pharmacies where user_id = auth.uid() and is_approved = true)
);
create policy "Customers can insert requests" on public.medicine_requests for insert with check (customer_id = auth.uid());
create policy "Customers can update their own requests" on public.medicine_requests for update using (customer_id = auth.uid());

-- 4. Quotes Policies
alter table public.quotes enable row level security;
create policy "Customers can view quotes for their requests" on public.quotes for select using (
  exists (select 1 from public.medicine_requests where id = request_id and customer_id = auth.uid())
);
create policy "Pharmacies can view their own quotes" on public.quotes for select using (
  exists (select 1 from public.pharmacies where id = pharmacy_id and user_id = auth.uid())
);
create policy "Pharmacies can insert quotes" on public.quotes for insert with check (
  exists (select 1 from public.pharmacies where id = pharmacy_id and user_id = auth.uid() and is_approved = true)
);
create policy "Pharmacies can update their own quotes" on public.quotes for update using (
  exists (select 1 from public.pharmacies where id = pharmacy_id and user_id = auth.uid())
);
create policy "Customers can update quote status" on public.quotes for update using (
  exists (select 1 from public.medicine_requests where id = request_id and customer_id = auth.uid())
);

-- --------------------------------------------------------
-- 5. Inventory Table
-- --------------------------------------------------------
create table public.inventory (
  id uuid default gen_random_uuid() primary key,
  pharmacy_id uuid references public.pharmacies on delete cascade not null,
  name text not null,
  company text,
  milligrams text,
  price numeric not null,
  stock integer not null default 0,
  description text,
  image_url text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

alter table public.inventory enable row level security;
create policy "Anyone can view inventory" on public.inventory for select using (true);
create policy "Pharmacy owners can insert inventory" on public.inventory for insert with check (exists (select 1 from public.pharmacies where id = pharmacy_id and user_id = auth.uid()));
create policy "Pharmacy owners can update inventory" on public.inventory for update using (exists (select 1 from public.pharmacies where id = pharmacy_id and user_id = auth.uid()));
create policy "Pharmacy owners can delete inventory" on public.inventory for delete using (exists (select 1 from public.pharmacies where id = pharmacy_id and user_id = auth.uid()));

insert into storage.buckets (id, name, public) values ('medicines', 'medicines', true) on conflict (id) do nothing;
create policy "Medicine images are publicly accessible." on storage.objects for select using (bucket_id = 'medicines');
create policy "Anyone can upload medicine images." on storage.objects for insert with check (bucket_id = 'medicines');
create policy "Anyone can update medicine images." on storage.objects for update using (bucket_id = 'medicines');

-- --------------------------------------------------------
-- 6. Messages Table
-- --------------------------------------------------------
create table public.messages (
  id uuid default gen_random_uuid() primary key,
  request_id uuid references public.medicine_requests on delete cascade not null,
  sender_id uuid references public.users on delete cascade not null,
  receiver_id uuid references public.users on delete cascade not null,
  content text not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

alter table public.messages enable row level security;
create policy "Users can read their own messages" on public.messages for select using (auth.uid() = sender_id or auth.uid() = receiver_id);
create policy "Users can insert messages" on public.messages for insert with check (auth.uid() = sender_id);

-- --------------------------------------------------------
-- 7. Favorite Pharmacies Table
-- --------------------------------------------------------
create table public.favorite_pharmacies (
  id uuid default gen_random_uuid() primary key,
  customer_id uuid references public.users on delete cascade not null,
  pharmacy_id uuid references public.pharmacies on delete cascade not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  unique(customer_id, pharmacy_id)
);

alter table public.favorite_pharmacies enable row level security;
create policy "Customers can manage their favorites" on public.favorite_pharmacies for all using (auth.uid() = customer_id);
