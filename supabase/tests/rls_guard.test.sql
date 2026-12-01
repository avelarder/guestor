-- Guard rails for the RLS model (issue #4). Catalog-driven so tables added
-- later are covered automatically.
begin;

create extension if not exists pgtap with schema extensions;

select plan(4);

-- Every public base table has RLS enabled.
select is_empty(
  $$
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'r'
      and not c.relrowsecurity
  $$,
  'every public table has row level security enabled'
);

-- The anon role has no table privileges on any public table.
select is_empty(
  $$
    select g.table_name, g.privilege_type
    from information_schema.role_table_grants g
    where g.table_schema = 'public'
      and g.grantee = 'anon'
  $$,
  'anon has no privileges on public tables'
);

-- The authenticated role has no DELETE privilege anywhere in public.
select is_empty(
  $$
    select g.table_name
    from information_schema.role_table_grants g
    where g.table_schema = 'public'
      and g.grantee = 'authenticated'
      and g.privilege_type = 'DELETE'
  $$,
  'authenticated has no DELETE privilege on public tables'
);

-- Default privileges for objects created by postgres in public grant nothing
-- to anon or authenticated (tables, sequences, functions).
select is_empty(
  $$
    select acl.item::text
    from pg_default_acl d
    cross join lateral unnest(d.defaclacl) as acl (item)
    where d.defaclnamespace = 'public'::regnamespace
      and d.defaclrole = 'postgres'::regrole
      and (acl.item::text like 'anon=%' or acl.item::text like 'authenticated=%')
      and regexp_replace(split_part(acl.item::text, '/', 1), '^.*=', '') <> ''
  $$,
  'default privileges for postgres in public grant nothing to anon or authenticated'
);

select * from finish();

rollback;
