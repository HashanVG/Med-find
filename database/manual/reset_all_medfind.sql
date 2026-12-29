-- DESTRUCTIVE. Run manually ONLY in a dedicated Medi Finder project after backup.
-- Deletes ALL login accounts (including admins) and all listed app records.
-- Empty Storage via the Dashboard first. This script never deletes Storage objects.
-- Run the whole file together. An error rolls back the entire reset.
begin;
set local lock_timeout = '8s';

do $reset$
declare
  tables_to_clear text;
  occupied_buckets text;
begin
  if to_regclass('public.users') is null or to_regclass('public.pharmacies') is null
     or to_regclass('public.inventory') is null then
    raise exception 'Missing Medi Finder tables. Check the selected project.';
  end if;
  select string_agg(format('%s (%s)', bucket_id, file_count), ', ' order by bucket_id)
    into occupied_buckets
    from (select bucket_id, count(*) as file_count from storage.objects group by bucket_id) as counts;
  if occupied_buckets is not null then
    raise exception 'Reset stopped. Storage buckets with files: %', occupied_buckets
      using hint = 'Back up files, then empty these buckets in Storage before retrying. Keep the buckets themselves.';
  end if;
  -- Some versions do not have all of these tables. Never cascade into unlisted tables.
  select string_agg(format('public.%I',tablename), ', ' order by tablename)
    into tables_to_clear from pg_catalog.pg_tables
    where schemaname='public' and tablename in (
      'messages','delivery_orders','favorite_pharmacies','quotes','medicine_requests',
      'inventory','medicines','pharmacies','users'
    );
  execute 'truncate table ' || tables_to_clear || ' restart identity restrict';
  delete from auth.users;
  if exists (select 1 from auth.users) or exists (select 1 from public.users) then
    raise exception 'Accounts remain. Reset rolled back.';
  end if;
end;
$reset$;
commit;

select (select count(*) from auth.users) as remaining_logins,
       (select count(*) from public.users) as remaining_profiles,
       (select count(*) from public.pharmacies) as remaining_pharmacies,
       (select count(*) from public.inventory) as remaining_inventory;
