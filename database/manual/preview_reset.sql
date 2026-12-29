-- Read-only inventory for the selected Supabase project. No personal records returned.
begin transaction read only;
select 'public' as area, t.tablename::text as name,
  ((xpath('/row/n/text()', query_to_xml(
    format('select count(*) as n from public.%I',t.tablename),false,true,'')))[1]::text)::bigint as rows_or_files
from pg_tables t where t.schemaname='public'
union all
select 'auth','users',count(*) from auth.users
union all
select 'storage',b.id,count(o.id)
from storage.buckets b left join storage.objects o on o.bucket_id=b.id group by b.id
order by 1,2;
commit;
