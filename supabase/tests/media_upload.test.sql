-- Media upload storage and media_assets constraints (issue #14).
begin;

create extension if not exists pgtap with schema extensions;

select plan(10);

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

create function tests.as_anon ()
returns void
language plpgsql
as $$
begin
  execute 'set local role anon';
  perform set_config(
    'request.jwt.claims',
    json_build_object('role', 'anon')::text,
    true
  );
end;
$$;

grant execute on all functions in schema tests to authenticated, anon;

-- ---------------------------------------------------------------------------
-- Bucket shape.
-- ---------------------------------------------------------------------------

select results_eq(
  $$
    select public, file_size_limit
    from storage.buckets
    where id = 'media'
  $$,
  $$values (false, 15728640::bigint)$$,
  'media bucket exists, is private and limited to 15 MiB'
);

select results_eq(
  $$
    select mime_type
    from storage.buckets b, unnest(b.allowed_mime_types) as mime_type
    where b.id = 'media'
    order by 1
  $$,
  $$values ('image/jpeg'::text), ('image/png'::text), ('image/webp'::text)$$,
  'media bucket allows jpeg, png and webp only'
);

-- ---------------------------------------------------------------------------
-- Neither anon nor authenticated can read or write objects in the bucket.
-- ---------------------------------------------------------------------------

select tests.authenticate_as ('a0000000-0000-0000-0000-000000000001');

select is_empty(
  $$select name from storage.objects where bucket_id = 'media'$$,
  'authenticated cannot select storage.objects in bucket media'
);

select throws_ok(
  $$insert into storage.objects (bucket_id, name)
    values ('media', 'authed.jpg')$$,
  '42501',
  null,
  'authenticated cannot insert storage.objects in bucket media'
);

select tests.as_anon ();

select is_empty(
  $$select name from storage.objects where bucket_id = 'media'$$,
  'anon cannot select storage.objects in bucket media'
);

select throws_ok(
  $$insert into storage.objects (bucket_id, name)
    values ('media', 'anon.jpg')$$,
  '42501',
  null,
  'anon cannot insert storage.objects in bucket media'
);

reset role;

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
    'd0000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'admin-d@test.local',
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
  );

insert into public.admins (id, name)
values
  ('d0000000-0000-0000-0000-000000000001', 'Admin D'),
  ('e0000000-0000-0000-0000-000000000001', 'Admin E')
on conflict (id) do update set name = excluded.name;

insert into public.properties (id, owner_id, slug, name, timezone)
values
  (
    'd0000000-0000-0000-0000-000000000010',
    'd0000000-0000-0000-0000-000000000001',
    'casa-d-pgtap',
    'Casa D',
    'Europe/Madrid'
  ),
  (
    'e0000000-0000-0000-0000-000000000010',
    'e0000000-0000-0000-0000-000000000001',
    'casa-e-pgtap',
    'Casa E',
    'Europe/Madrid'
  );

insert into public.sections (id, property_id, name, kind)
values
  ('d0000000-0000-0000-0000-000000000011', 'd0000000-0000-0000-0000-000000000010', 'D section', 'inside'),
  ('e0000000-0000-0000-0000-000000000011', 'e0000000-0000-0000-0000-000000000010', 'E section', 'inside');

-- ---------------------------------------------------------------------------
-- kind/source check constraint.
-- ---------------------------------------------------------------------------

select throws_ok(
  $$insert into public.media_assets (property_id, section_id, kind)
    values ('d0000000-0000-0000-0000-000000000010', 'd0000000-0000-0000-0000-000000000011', 'image')$$,
  '23514',
  null,
  'image without storage_path is rejected'
);

select throws_ok(
  $$insert into public.media_assets (property_id, section_id, kind)
    values ('d0000000-0000-0000-0000-000000000010', 'd0000000-0000-0000-0000-000000000011', 'video')$$,
  '23514',
  null,
  'video without mux_upload_id is rejected'
);

select lives_ok(
  $$insert into public.media_assets (property_id, section_id, kind, storage_path)
    values ('d0000000-0000-0000-0000-000000000010', 'd0000000-0000-0000-0000-000000000011', 'image', 'd/x.jpg')$$,
  'image with storage_path is accepted'
);

-- ---------------------------------------------------------------------------
-- Tenancy: admin D cannot insert media into E's property/section.
-- ---------------------------------------------------------------------------

select tests.authenticate_as ('d0000000-0000-0000-0000-000000000001');

select throws_ok(
  $$insert into public.media_assets (property_id, section_id, kind, storage_path)
    values ('e0000000-0000-0000-0000-000000000010', 'e0000000-0000-0000-0000-000000000011', 'image', 'e/x.jpg')$$,
  '42501',
  null,
  'admin D cannot insert media_assets into E property'
);

select * from finish();

rollback;
