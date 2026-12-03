-- Section management: reorder/soft-delete RPCs, check constraints and
-- column-level grants (issue #9).
-- Fixtures inserted as postgres; assertions run as authenticated/anon.
begin;

create extension if not exists pgtap with schema extensions;

select plan(26);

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
-- Fixtures: admins F and G with one property each; sections on F's property,
-- one knowledge item and one media asset attached to sections.
-- ---------------------------------------------------------------------------

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, confirmation_token, recovery_token,
  email_change_token_new, email_change, raw_app_meta_data,
  raw_user_meta_data, created_at, updated_at
)
values
  (
    'f0000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'admin-f@test.local',
    extensions.crypt('password', extensions.gen_salt('bf')),
    now(), '', '', '', '', '{}', '{}', now(), now()
  ),
  (
    'a0000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'admin-g@test.local',
    extensions.crypt('password', extensions.gen_salt('bf')),
    now(), '', '', '', '', '{}', '{}', now(), now()
  );

insert into public.admins (id, name)
values
  ('f0000000-0000-0000-0000-000000000001', 'Admin F'),
  ('a0000000-0000-0000-0000-000000000001', 'Admin G')
on conflict (id) do update set name = excluded.name;

insert into public.properties (id, owner_id, slug, name, timezone)
values
  (
    'f0000000-0000-0000-0000-000000000010',
    'f0000000-0000-0000-0000-000000000001',
    'casa-f-pgtap', 'Casa F', 'Europe/Madrid'
  ),
  (
    'a0000000-0000-0000-0000-000000000010',
    'a0000000-0000-0000-0000-000000000001',
    'casa-g-pgtap', 'Casa G', 'UTC'
  );

insert into public.sections (id, property_id, name, kind, position)
values
  ('f0000000-0000-0000-0000-000000000011',
    'f0000000-0000-0000-0000-000000000010', 'Kitchen', 'inside', 0),
  ('f0000000-0000-0000-0000-000000000012',
    'f0000000-0000-0000-0000-000000000010', 'Bedroom', 'inside', 1),
  ('f0000000-0000-0000-0000-000000000013',
    'f0000000-0000-0000-0000-000000000010', 'Pool', 'outside', 0),
  ('f0000000-0000-0000-0000-000000000014',
    'f0000000-0000-0000-0000-000000000010', 'Garage', 'inside', 2),
  ('a0000000-0000-0000-0000-000000000011',
    'a0000000-0000-0000-0000-000000000010', 'Hall', 'inside', 0);

insert into public.knowledge_items
  (id, property_id, section_id, type, title)
values
  ('f0000000-0000-0000-0000-000000000021',
    'f0000000-0000-0000-0000-000000000010',
    'f0000000-0000-0000-0000-000000000012', 'appliance', 'Oven');

insert into public.media_assets
  (id, property_id, section_id, kind, storage_path)
values
  ('f0000000-0000-0000-0000-000000000022',
    'f0000000-0000-0000-0000-000000000010',
    'f0000000-0000-0000-0000-000000000014', 'image',
    'f0000000-0000-0000-0000-000000000010/garage.jpg');

-- ---------------------------------------------------------------------------
-- Owner reorders: positions become the array indices.
-- ---------------------------------------------------------------------------

select tests.authenticate_as ('f0000000-0000-0000-0000-000000000001');

select lives_ok(
  $$select public.reorder_sections(
    'f0000000-0000-0000-0000-000000000010',
    array[
      'f0000000-0000-0000-0000-000000000013',
      'f0000000-0000-0000-0000-000000000011',
      'f0000000-0000-0000-0000-000000000012',
      'f0000000-0000-0000-0000-000000000014'
    ]::uuid[])$$,
  'owner can reorder their sections'
);

select is(
  (select array_agg(id order by position)
     from public.sections
     where property_id = 'f0000000-0000-0000-0000-000000000010'
       and deleted_at is null),
  array[
    'f0000000-0000-0000-0000-000000000013',
    'f0000000-0000-0000-0000-000000000011',
    'f0000000-0000-0000-0000-000000000012',
    'f0000000-0000-0000-0000-000000000014'
  ]::uuid[],
  'positions equal the array indices'
);

-- Exact-set enforcement: missing, foreign and duplicate ids → 22023.

select throws_ok(
  $$select public.reorder_sections(
    'f0000000-0000-0000-0000-000000000010',
    array[
      'f0000000-0000-0000-0000-000000000011',
      'f0000000-0000-0000-0000-000000000012',
      'f0000000-0000-0000-0000-000000000013'
    ]::uuid[])$$,
  '22023',
  null,
  'a list missing a section is rejected'
);

select throws_ok(
  $$select public.reorder_sections(
    'f0000000-0000-0000-0000-000000000010',
    array[
      'f0000000-0000-0000-0000-000000000011',
      'f0000000-0000-0000-0000-000000000012',
      'f0000000-0000-0000-0000-000000000013',
      'a0000000-0000-0000-0000-000000000011',
      'f0000000-0000-0000-0000-000000000014'
    ]::uuid[])$$,
  '22023',
  null,
  'a list with a foreign section is rejected'
);

select throws_ok(
  $$select public.reorder_sections(
    'f0000000-0000-0000-0000-000000000010',
    array[
      'f0000000-0000-0000-0000-000000000011',
      'f0000000-0000-0000-0000-000000000012',
      'f0000000-0000-0000-0000-000000000013',
      'f0000000-0000-0000-0000-000000000013'
    ]::uuid[])$$,
  '22023',
  null,
  'a list with a duplicate section is rejected'
);

select is(
  (select array_agg(id order by position)
     from public.sections
     where property_id = 'f0000000-0000-0000-0000-000000000010'
       and deleted_at is null),
  array[
    'f0000000-0000-0000-0000-000000000013',
    'f0000000-0000-0000-0000-000000000011',
    'f0000000-0000-0000-0000-000000000012',
    'f0000000-0000-0000-0000-000000000014'
  ]::uuid[],
  'rejected reorders change nothing'
);

-- Other admin and anon cannot reorder.

select tests.authenticate_as ('a0000000-0000-0000-0000-000000000001');

select throws_ok(
  $$select public.reorder_sections(
    'f0000000-0000-0000-0000-000000000010',
    array[
      'f0000000-0000-0000-0000-000000000011',
      'f0000000-0000-0000-0000-000000000012',
      'f0000000-0000-0000-0000-000000000013',
      'f0000000-0000-0000-0000-000000000014'
    ]::uuid[])$$,
  '42501',
  null,
  'another admin cannot reorder the sections'
);

select tests.as_anon ();

select throws_ok(
  $$select public.reorder_sections(
    'f0000000-0000-0000-0000-000000000010',
    array[
      'f0000000-0000-0000-0000-000000000011',
      'f0000000-0000-0000-0000-000000000012',
      'f0000000-0000-0000-0000-000000000013',
      'f0000000-0000-0000-0000-000000000014'
    ]::uuid[])$$,
  '42501',
  null,
  'anon cannot call reorder_sections'
);

-- Reorder and soft delete on a soft-deleted property → 42501.

set local role postgres;

update public.properties
  set deleted_at = now()
  where id = 'a0000000-0000-0000-0000-000000000010';

select tests.authenticate_as ('a0000000-0000-0000-0000-000000000001');

select throws_ok(
  $$select public.reorder_sections(
    'a0000000-0000-0000-0000-000000000010',
    array['a0000000-0000-0000-0000-000000000011']::uuid[])$$,
  '42501',
  null,
  'a deleted property cannot be reordered'
);

select throws_ok(
  $$select public.soft_delete_section(
    'a0000000-0000-0000-0000-000000000011')$$,
  '42501',
  null,
  'a section of a deleted property cannot be deleted'
);

-- ---------------------------------------------------------------------------
-- soft_delete_section: blocked by live content, then allowed.
-- ---------------------------------------------------------------------------

select tests.authenticate_as ('f0000000-0000-0000-0000-000000000001');

select throws_ok(
  $$select public.soft_delete_section(
    'f0000000-0000-0000-0000-000000000012')$$,
  '23503',
  null,
  'a section with a live knowledge item cannot be deleted'
);

select throws_ok(
  $$select public.soft_delete_section(
    'f0000000-0000-0000-0000-000000000014')$$,
  '23503',
  null,
  'a section with a live media asset cannot be deleted'
);

set local role postgres;

update public.knowledge_items
  set deleted_at = now()
  where id = 'f0000000-0000-0000-0000-000000000021';

update public.media_assets
  set deleted_at = now()
  where id = 'f0000000-0000-0000-0000-000000000022';

select tests.authenticate_as ('f0000000-0000-0000-0000-000000000001');

select lives_ok(
  $$select public.soft_delete_section(
    'f0000000-0000-0000-0000-000000000012')$$,
  'owner can soft delete a section once its content is gone'
);

set local role postgres;

select ok(
  (select deleted_at is not null from public.sections
    where id = 'f0000000-0000-0000-0000-000000000012'),
  'soft delete stamps deleted_at'
);

select tests.authenticate_as ('f0000000-0000-0000-0000-000000000001');

select lives_ok(
  $$select public.soft_delete_section(
    'f0000000-0000-0000-0000-000000000014')$$,
  'owner can soft delete the media section after cleanup'
);

set local role postgres;

select ok(
  (select deleted_at is not null from public.sections
    where id = 'f0000000-0000-0000-0000-000000000014'),
  'media section is soft deleted once its asset is removed'
);

select tests.authenticate_as ('f0000000-0000-0000-0000-000000000001');

select throws_ok(
  $$select public.soft_delete_section(
    'f0000000-0000-0000-0000-000000000012')$$,
  '42501',
  null,
  'an already-deleted section cannot be deleted again'
);

select tests.authenticate_as ('a0000000-0000-0000-0000-000000000001');

select throws_ok(
  $$select public.soft_delete_section(
    'f0000000-0000-0000-0000-000000000011')$$,
  '42501',
  null,
  'another admin cannot soft delete the section'
);

select tests.as_anon ();

select throws_ok(
  $$select public.soft_delete_section(
    'f0000000-0000-0000-0000-000000000011')$$,
  '42501',
  null,
  'anon cannot call soft_delete_section'
);

-- ---------------------------------------------------------------------------
-- Column-level grants and check constraints.
-- ---------------------------------------------------------------------------

select tests.authenticate_as ('f0000000-0000-0000-0000-000000000001');

select throws_ok(
  $$update public.sections set deleted_at = now()
    where id = 'f0000000-0000-0000-0000-000000000011'$$,
  '42501',
  null,
  'authenticated cannot update deleted_at directly'
);

select throws_ok(
  $$update public.sections set
    property_id = 'a0000000-0000-0000-0000-000000000010'
    where id = 'f0000000-0000-0000-0000-000000000011'$$,
  '42501',
  null,
  'authenticated cannot update property_id directly'
);

select throws_ok(
  $$insert into public.sections
    (property_id, name, kind, position, deleted_at)
    values ('f0000000-0000-0000-0000-000000000010', 'x', 'inside', 0,
      now())$$,
  '42501',
  null,
  'authenticated cannot insert deleted_at'
);

select throws_ok(
  $$insert into public.sections (property_id, name, kind)
    values ('f0000000-0000-0000-0000-000000000010', '   ', 'inside')$$,
  '23514',
  null,
  'blank section names are rejected'
);

select throws_ok(
  $$insert into public.sections (property_id, name, kind)
    values ('f0000000-0000-0000-0000-000000000010',
      repeat('x', 61), 'inside')$$,
  '23514',
  null,
  'section names over 60 chars are rejected'
);

select throws_ok(
  $$insert into public.sections (property_id, name, kind, position)
    values ('f0000000-0000-0000-0000-000000000010', 'x', 'inside', -1)$$,
  '23514',
  null,
  'negative positions are rejected'
);

select lives_ok(
  $$update public.sections set name = 'Kitchen 2'
    where id = 'f0000000-0000-0000-0000-000000000011'$$,
  'owner can still update writable columns directly'
);

select * from finish();
rollback;
