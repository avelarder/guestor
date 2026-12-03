-- Typed knowledge items: column grants, check constraints and the
-- soft-delete / apply-template RPCs (issue #10).
-- Fixtures inserted as postgres; assertions run as authenticated/anon.
begin;

create extension if not exists pgtap with schema extensions;

select plan(30);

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
-- Fixtures: admins F and G. F's property has a "kitchen" section (lowercase,
-- for the reuse check) and one item; G has an empty property plus a
-- soft-deleted property with an item.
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
    'authenticated', 'authenticated', 'admin-kf@test.local',
    extensions.crypt('password', extensions.gen_salt('bf')),
    now(), '', '', '', '', '{}', '{}', now(), now()
  ),
  (
    'a0000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'admin-kg@test.local',
    extensions.crypt('password', extensions.gen_salt('bf')),
    now(), '', '', '', '', '{}', '{}', now(), now()
  );

insert into public.admins (id, name)
values
  ('f0000000-0000-0000-0000-000000000001', 'Admin KF'),
  ('a0000000-0000-0000-0000-000000000001', 'Admin KG')
on conflict (id) do update set name = excluded.name;

insert into public.properties (id, owner_id, slug, name, timezone)
values
  (
    'f0000000-0000-0000-0000-000000000010',
    'f0000000-0000-0000-0000-000000000001',
    'casa-kf-pgtap', 'Casa KF', 'Europe/Madrid'
  ),
  (
    'a0000000-0000-0000-0000-000000000010',
    'a0000000-0000-0000-0000-000000000001',
    'casa-kg-pgtap', 'Casa KG', 'UTC'
  ),
  (
    'a0000000-0000-0000-0000-000000000011',
    'a0000000-0000-0000-0000-000000000001',
    'casa-kg-deleted', 'Casa KG old', 'UTC'
  );

update public.properties
  set deleted_at = now()
  where id = 'a0000000-0000-0000-0000-000000000011';

insert into public.sections (id, property_id, name, kind, position)
values
  ('f0000000-0000-0000-0000-000000000011',
    'f0000000-0000-0000-0000-000000000010', 'kitchen', 'inside', 0);

insert into public.knowledge_items
  (id, property_id, section_id, type, title)
values
  (
    'f0000000-0000-0000-0000-000000000021',
    'f0000000-0000-0000-0000-000000000010',
    'f0000000-0000-0000-0000-000000000011', 'rule', 'House rules'
  ),
  (
    'a0000000-0000-0000-0000-000000000021',
    'a0000000-0000-0000-0000-000000000011',
    null, 'rule', 'Old rules'
  );

-- ---------------------------------------------------------------------------
-- Column-level grants: type, property_id and deleted_at are not writable.
-- ---------------------------------------------------------------------------

select tests.authenticate_as ('f0000000-0000-0000-0000-000000000001');

select throws_ok(
  $$update public.knowledge_items set type = 'faq'
    where id = 'f0000000-0000-0000-0000-000000000021'$$,
  '42501',
  null,
  'authenticated cannot update type directly'
);

select throws_ok(
  $$update public.knowledge_items set
    property_id = 'a0000000-0000-0000-0000-000000000010'
    where id = 'f0000000-0000-0000-0000-000000000021'$$,
  '42501',
  null,
  'authenticated cannot update property_id directly'
);

select throws_ok(
  $$update public.knowledge_items set deleted_at = now()
    where id = 'f0000000-0000-0000-0000-000000000021'$$,
  '42501',
  null,
  'authenticated cannot update deleted_at directly'
);

-- ---------------------------------------------------------------------------
-- Check constraints.
-- ---------------------------------------------------------------------------

select throws_ok(
  $$insert into public.knowledge_items (property_id, type, title)
    values ('f0000000-0000-0000-0000-000000000010', 'rule', '   ')$$,
  '23514',
  null,
  'blank titles are rejected'
);

select throws_ok(
  $$insert into public.knowledge_items (property_id, type, title)
    values ('f0000000-0000-0000-0000-000000000010', 'rule',
      repeat('x', 121))$$,
  '23514',
  null,
  'titles over 120 chars are rejected'
);

select throws_ok(
  $$insert into public.knowledge_items (property_id, type, title, body_md)
    values ('f0000000-0000-0000-0000-000000000010', 'rule', 'x',
      repeat('x', 5001))$$,
  '23514',
  null,
  'bodies over 5000 chars are rejected'
);

select throws_ok(
  $$insert into public.knowledge_items (property_id, type, title, data)
    values ('f0000000-0000-0000-0000-000000000010', 'rule', 'x',
      '[]'::jsonb)$$,
  '23514',
  null,
  'non-object data is rejected'
);

select throws_ok(
  $$insert into public.knowledge_items
    (property_id, type, title, schedule)
    values ('f0000000-0000-0000-0000-000000000010', 'rule', 'x',
      '{"freq":"daily","times":["08:00"]}'::jsonb)$$,
  '23514',
  null,
  'schedule is only allowed on schedule items'
);

select throws_ok(
  $$insert into public.knowledge_items (property_id, type, title)
    values ('f0000000-0000-0000-0000-000000000010', 'schedule', 'x')$$,
  '23514',
  null,
  'schedule items must carry a schedule'
);

-- ---------------------------------------------------------------------------
-- soft_delete_knowledge_item.
-- ---------------------------------------------------------------------------

select lives_ok(
  $$select public.soft_delete_knowledge_item(
    'f0000000-0000-0000-0000-000000000021')$$,
  'owner can soft delete their item'
);

set local role postgres;

select ok(
  (select deleted_at is not null from public.knowledge_items
    where id = 'f0000000-0000-0000-0000-000000000021'),
  'soft delete stamps deleted_at'
);

select tests.authenticate_as ('f0000000-0000-0000-0000-000000000001');

select throws_ok(
  $$select public.soft_delete_knowledge_item(
    'f0000000-0000-0000-0000-000000000021')$$,
  '42501',
  null,
  'an already-deleted item cannot be deleted again'
);

select tests.authenticate_as ('a0000000-0000-0000-0000-000000000001');

select throws_ok(
  $$select public.soft_delete_knowledge_item(
    'a0000000-0000-0000-0000-000000000021')$$,
  '42501',
  null,
  'an item of a deleted property cannot be deleted'
);

select tests.as_anon ();

select throws_ok(
  $$select public.soft_delete_knowledge_item(
    'f0000000-0000-0000-0000-000000000021')$$,
  '42501',
  null,
  'anon cannot call soft_delete_knowledge_item'
);

-- ---------------------------------------------------------------------------
-- apply_knowledge_template: creates + reuses sections, inserts items.
-- (F's only item was soft-deleted above, so the base is empty again.)
-- ---------------------------------------------------------------------------

select tests.authenticate_as ('f0000000-0000-0000-0000-000000000001');

select lives_ok(
  $$select public.apply_knowledge_template(
    'f0000000-0000-0000-0000-000000000010',
    '[
      {"key":"kitchen","name":"Kitchen","kind":"inside","icon":"cooking-pot"},
      {"key":"garden","name":"Garden","kind":"outside","icon":"trees"}
    ]'::jsonb,
    '[
      {"section_key":null,"type":"instruction","title":"Wi-Fi",
       "body_md":"","data":{"steps":["Connect"]},
       "schedule":null,"visibility":"stay_only"},
      {"section_key":"garden","type":"item_location","title":"Trash bins",
       "body_md":"","data":{"item":"Bins","location":"Shed"},
       "schedule":null,"visibility":"public"},
      {"section_key":"kitchen","type":"faq","title":"Oven?",
       "body_md":"Turn the dial.","data":{},
       "schedule":null,"visibility":"public"}
    ]'::jsonb)$$,
  'owner can apply a template to an empty knowledge base'
);

set local role postgres;

select is(
  (select count(*)::int from public.sections
    where property_id = 'f0000000-0000-0000-0000-000000000010'
      and deleted_at is null),
  2,
  'the template created one new section and reused kitchen'
);

select is(
  (select count(*)::int from public.sections
    where property_id = 'f0000000-0000-0000-0000-000000000010'
      and deleted_at is null
      and lower(btrim(name)) = 'kitchen' and kind = 'inside'),
  1,
  'same kind + name (case-insensitive) sections are reused'
);

select is(
  (select count(*)::int from public.knowledge_items
    where property_id = 'f0000000-0000-0000-0000-000000000010'
      and deleted_at is null),
  3,
  'the template inserted its items'
);

select is(
  (select count(*)::int from public.knowledge_items
    where property_id = 'f0000000-0000-0000-0000-000000000010'
      and section_id = 'f0000000-0000-0000-0000-000000000011'
      and deleted_at is null),
  1,
  'section_key resolves to the reused section'
);

select tests.authenticate_as ('f0000000-0000-0000-0000-000000000001');

select throws_ok(
  $$select public.apply_knowledge_template(
    'f0000000-0000-0000-0000-000000000010',
    '[]'::jsonb,
    '[
      {"section_key":null,"type":"rule","title":"x","body_md":"",
       "data":{},"schedule":null,"visibility":"public"}
    ]'::jsonb)$$,
  '23505',
  null,
  'a template cannot be applied to a non-empty knowledge base'
);

set local role postgres;

select is(
  (select count(*)::int from public.knowledge_items
    where property_id = 'f0000000-0000-0000-0000-000000000010'
      and deleted_at is null),
  3,
  'a rejected template leaves no partial rows'
);

-- Other admin and anon cannot apply the template.

select tests.authenticate_as ('a0000000-0000-0000-0000-000000000001');

select throws_ok(
  $$select public.apply_knowledge_template(
    'f0000000-0000-0000-0000-000000000010',
    '[]'::jsonb, '[]'::jsonb)$$,
  '42501',
  null,
  'another admin cannot apply the template'
);

select throws_ok(
  $$select public.apply_knowledge_template(
    'a0000000-0000-0000-0000-000000000011',
    '[]'::jsonb, '[]'::jsonb)$$,
  '42501',
  null,
  'a template cannot be applied to a deleted property'
);

select tests.as_anon ();

select throws_ok(
  $$select public.apply_knowledge_template(
    'f0000000-0000-0000-0000-000000000010',
    '[]'::jsonb, '[]'::jsonb)$$,
  '42501',
  null,
  'anon cannot call apply_knowledge_template'
);

-- Unknown section_key → 22023 with no partial rows.

select tests.authenticate_as ('a0000000-0000-0000-0000-000000000001');

select throws_ok(
  $$select public.apply_knowledge_template(
    'a0000000-0000-0000-0000-000000000010',
    '[
      {"key":"kitchen","name":"Kitchen","kind":"inside","icon":"cooking-pot"}
    ]'::jsonb,
    '[
      {"section_key":"nope","type":"rule","title":"x","body_md":"",
       "data":{},"schedule":null,"visibility":"public"}
    ]'::jsonb)$$,
  '22023',
  null,
  'an unknown section_key is rejected'
);

set local role postgres;

select is(
  (select count(*)::int from public.sections
    where property_id = 'a0000000-0000-0000-0000-000000000010'
      and deleted_at is null)
  +
  (select count(*)::int from public.knowledge_items
    where property_id = 'a0000000-0000-0000-0000-000000000010'
      and deleted_at is null),
  0,
  'a rejected template inserts nothing'
);

-- Section limit: at 50 live sections a new template section → 54000.

insert into public.sections (property_id, name, kind, position)
select 'a0000000-0000-0000-0000-000000000010',
  'S' || g, 'inside', g - 1
from generate_series(1, 50) as g;

select tests.authenticate_as ('a0000000-0000-0000-0000-000000000001');

select throws_ok(
  $$select public.apply_knowledge_template(
    'a0000000-0000-0000-0000-000000000010',
    '[
      {"key":"kitchen","name":"Kitchen","kind":"inside","icon":"cooking-pot"}
    ]'::jsonb,
    '[
      {"section_key":"kitchen","type":"rule","title":"x","body_md":"",
       "data":{},"schedule":null,"visibility":"public"}
    ]'::jsonb)$$,
  '54000',
  null,
  'a template that would exceed 50 sections is rejected'
);

set local role postgres;

select is(
  (select count(*)::int from public.sections
    where property_id = 'a0000000-0000-0000-0000-000000000010'
      and deleted_at is null),
  50,
  'a section-limit rejection inserts nothing'
);

-- ---------------------------------------------------------------------------
-- A section can be soft-deleted once its items are deleted (#9 behaviour
-- now reachable through soft-deleted knowledge items).
-- ---------------------------------------------------------------------------

select tests.authenticate_as ('f0000000-0000-0000-0000-000000000001');

select throws_ok(
  $$select public.soft_delete_section(
    'f0000000-0000-0000-0000-000000000011')$$,
  '23503',
  null,
  'a section with a live knowledge item cannot be deleted'
);

set local role postgres;

update public.knowledge_items
  set deleted_at = now()
  where section_id = 'f0000000-0000-0000-0000-000000000011';

select tests.authenticate_as ('f0000000-0000-0000-0000-000000000001');

select lives_ok(
  $$select public.soft_delete_section(
    'f0000000-0000-0000-0000-000000000011')$$,
  'a section can be deleted once its items are deleted'
);

select * from finish();
rollback;
