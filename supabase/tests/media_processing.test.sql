-- Media processing pipeline: `failed` status, AI columns, dimension checks
-- and the sweeper index (issue #15).
begin;

create extension if not exists pgtap with schema extensions;

select plan(12);

create schema tests;

grant usage on schema tests to authenticated, anon;
grant usage on schema extensions to authenticated, anon;

create function tests.authenticate_as (uid uuid)
returns void
language plpgsql
as $$
begin
  execute 'set local role authenticated';
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', uid, 'role', 'authenticated')::text,
    true
  );
end;
$$;

grant execute on all functions in schema tests to authenticated, anon;

-- ---------------------------------------------------------------------------
-- media_status gained the terminal 'failed' value.
-- ---------------------------------------------------------------------------

select lives_ok(
  $$select 'failed'::public.media_status$$,
  'media_status accepts the failed value'
);

-- ---------------------------------------------------------------------------
-- New processing columns exist with the documented types/defaults.
-- ---------------------------------------------------------------------------

select ok(
  exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'media_assets'
      and column_name = 'ai_visible_items'
      and data_type = 'ARRAY'
      and is_nullable = 'NO'
  ),
  'ai_visible_items is a not-null array column'
);

select ok(
  exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'media_assets'
      and column_name = 'processing_error'
      and data_type = 'text'
  ),
  'processing_error column exists'
);

select ok(
  exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'media_assets'
      and column_name = 'width'
      and data_type = 'integer'
  ),
  'width column exists'
);

select ok(
  exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'media_assets'
      and column_name = 'height'
      and data_type = 'integer'
  ),
  'height column exists'
);

-- ---------------------------------------------------------------------------
-- Fixtures: two admins, one property each, one section each.
-- ---------------------------------------------------------------------------

insert into auth.users (
  id,
  instance_id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  confirmation_token,
  recovery_token,
  email_change_token_new,
  email_change,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at
)
values
  (
    'f0000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'admin-f@test.local',
    extensions.crypt('password', extensions.gen_salt('bf')),
    now(),
    '',
    '',
    '',
    '',
    '{}',
    '{}',
    now(),
    now()
  ),
  (
    'fa000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'admin-fa@test.local',
    extensions.crypt('password', extensions.gen_salt('bf')),
    now(),
    '',
    '',
    '',
    '',
    '{}',
    '{}',
    now(),
    now()
  );

insert into public.admins (id, name)
values
  ('f0000000-0000-0000-0000-000000000001', 'Admin F'),
  ('fa000000-0000-0000-0000-000000000001', 'Admin FA')
on conflict (id) do update set name = excluded.name;

insert into public.properties (id, owner_id, slug, name, timezone)
values
  (
    'f0000000-0000-0000-0000-000000000010',
    'f0000000-0000-0000-0000-000000000001',
    'casa-f-pgtap',
    'Casa F',
    'Europe/Madrid'
  ),
  (
    'fa000000-0000-0000-0000-000000000010',
    'fa000000-0000-0000-0000-000000000001',
    'casa-fa-pgtap',
    'Casa FA',
    'Europe/Madrid'
  );

insert into public.sections (id, property_id, name, kind)
values
  ('f0000000-0000-0000-0000-000000000011', 'f0000000-0000-0000-0000-000000000010', 'F section', 'inside'),
  ('fa000000-0000-0000-0000-000000000011', 'fa000000-0000-0000-0000-000000000010', 'FA section', 'inside');

insert into public.media_assets (
  id,
  property_id,
  section_id,
  kind,
  storage_path,
  status
)
values (
  'f0000000-0000-0000-0000-0000000000aa',
  'f0000000-0000-0000-0000-000000000010',
  'f0000000-0000-0000-0000-000000000011',
  'image',
  'f/x.jpg',
  'failed'
);

insert into public.media_assets (property_id, section_id, kind, storage_path)
values (
  'fa000000-0000-0000-0000-000000000010',
  'fa000000-0000-0000-0000-000000000011',
  'image',
  'fa/x.jpg'
);

-- ai_visible_items defaults to an empty array.
select results_eq(
  $$
    select ai_visible_items
    from public.media_assets
    where id = 'f0000000-0000-0000-0000-0000000000aa'
  $$,
  $$values ('{}'::text[])$$,
  'ai_visible_items defaults to empty array'
);

-- ---------------------------------------------------------------------------
-- width/height must be positive when set.
-- ---------------------------------------------------------------------------

select throws_ok(
  $$update public.media_assets set width = 0
    where id = 'f0000000-0000-0000-0000-0000000000aa'$$,
  '23514',
  null,
  'width = 0 is rejected'
);

select throws_ok(
  $$update public.media_assets set height = -10
    where id = 'f0000000-0000-0000-0000-0000000000aa'$$,
  '23514',
  null,
  'negative height is rejected'
);

select lives_ok(
  $$update public.media_assets set width = 1920, height = 1080
    where id = 'f0000000-0000-0000-0000-0000000000aa'$$,
  'positive width and height are accepted'
);

-- ---------------------------------------------------------------------------
-- Sweeper index on (status, created_at) for live rows.
-- ---------------------------------------------------------------------------

select has_index(
  'public',
  'media_assets',
  'media_assets_status_created_at_idx',
  'sweeper index on (status, created_at) exists'
);

select ok(
  exists (
    select 1
    from pg_indexes
    where schemaname = 'public'
      and tablename = 'media_assets'
      and indexname = 'media_assets_status_created_at_idx'
      and indexdef ilike '%deleted_at is null%'
  ),
  'sweeper index only covers rows where deleted_at is null'
);

-- ---------------------------------------------------------------------------
-- Tenancy: admin F cannot read FA's media.
-- ---------------------------------------------------------------------------

select tests.authenticate_as ('f0000000-0000-0000-0000-000000000001');

select is_empty(
  $$select id from public.media_assets
    where property_id = 'fa000000-0000-0000-0000-000000000010'$$,
  'admin F cannot read media_assets of FA property'
);

select * from finish();

rollback;
