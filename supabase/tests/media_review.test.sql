-- Media review queue (issue #16): reviewed_at, the published caption/alt
-- check and the cross-property cover FK.
begin;

create extension if not exists pgtap with schema extensions;

select plan(7);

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

select ok(
  exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'media_assets'
      and column_name = 'reviewed_at'
      and data_type = 'timestamp with time zone'
  ),
  'reviewed_at column exists'
);

-- ---------------------------------------------------------------------------
-- Fixtures: two admins, one property, section and media row each.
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
    'e0000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'admin-e@test.local',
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
    'eb000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'admin-eb@test.local',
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
  ('e0000000-0000-0000-0000-000000000001', 'Admin E'),
  ('eb000000-0000-0000-0000-000000000001', 'Admin EB')
on conflict (id) do update set name = excluded.name;

insert into public.properties (id, owner_id, slug, name, timezone)
values
  (
    'e0000000-0000-0000-0000-000000000010',
    'e0000000-0000-0000-0000-000000000001',
    'casa-e-pgtap',
    'Casa E',
    'Europe/Madrid'
  ),
  (
    'eb000000-0000-0000-0000-000000000010',
    'eb000000-0000-0000-0000-000000000001',
    'casa-eb-pgtap',
    'Casa EB',
    'Europe/Madrid'
  );

insert into public.sections (id, property_id, name, kind)
values
  ('e0000000-0000-0000-0000-000000000011', 'e0000000-0000-0000-0000-000000000010', 'E section', 'inside'),
  ('eb000000-0000-0000-0000-000000000011', 'eb000000-0000-0000-0000-000000000010', 'EB section', 'inside');

insert into public.media_assets (
  id,
  property_id,
  section_id,
  kind,
  storage_path,
  status
)
values
  (
    'e0000000-0000-0000-0000-0000000000aa',
    'e0000000-0000-0000-0000-000000000010',
    'e0000000-0000-0000-0000-000000000011',
    'image',
    'e/x.jpg',
    'needs_review'
  ),
  (
    'eb000000-0000-0000-0000-0000000000aa',
    'eb000000-0000-0000-0000-000000000010',
    'eb000000-0000-0000-0000-000000000011',
    'image',
    'eb/x.jpg',
    'needs_review'
  );

-- ---------------------------------------------------------------------------
-- Publishing requires a non-blank caption and alt.
-- ---------------------------------------------------------------------------

select throws_ok(
  $$update public.media_assets set status = 'published'
    where id = 'e0000000-0000-0000-0000-0000000000aa'$$,
  '23514',
  null,
  'publishing without caption/alt is rejected'
);

select throws_ok(
  $$update public.media_assets set status = 'published', caption = '   ', alt = 'x'
    where id = 'e0000000-0000-0000-0000-0000000000aa'$$,
  '23514',
  null,
  'a whitespace-only caption is rejected'
);

select lives_ok(
  $$update public.media_assets
      set status = 'published', caption = 'Pool', alt = 'The pool'
    where id = 'e0000000-0000-0000-0000-0000000000aa'$$,
  'publishing with caption and alt succeeds'
);

-- ---------------------------------------------------------------------------
-- The composite FK keeps the cover inside the same property.
-- ---------------------------------------------------------------------------

select throws_ok(
  $$update public.properties
      set cover_media_id = 'eb000000-0000-0000-0000-0000000000aa'
    where id = 'e0000000-0000-0000-0000-000000000010'$$,
  '23503',
  null,
  'cover cannot reference another property''s media'
);

-- ---------------------------------------------------------------------------
-- RLS: admin EB cannot publish admin E's media.
-- ---------------------------------------------------------------------------

select tests.authenticate_as ('eb000000-0000-0000-0000-000000000001');

select results_eq(
  $$with u as (
      update public.media_assets
        set status = 'published', caption = 'x', alt = 'x'
        where id = 'e0000000-0000-0000-0000-0000000000aa'
        returning 1
    ) select count(*)::int from u$$,
  $$values (0)$$,
  'admin EB cannot update admin E''s media to published'
);

-- But EB can pick its own published media as the cover (column grant).
update public.media_assets
  set status = 'published', caption = 'x', alt = 'x'
  where id = 'eb000000-0000-0000-0000-0000000000aa';

select lives_ok(
  $$update public.properties
      set cover_media_id = 'eb000000-0000-0000-0000-0000000000aa'
    where id = 'eb000000-0000-0000-0000-000000000010'$$,
  'owner can set cover_media_id on its own property'
);

select * from finish();
rollback;
