-- Onboarding wizard (issue #17): the checkin_essential column, its grants,
-- the template RPC flag and guest_sessions.wizard_state isolation.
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
-- Fixtures: admin W with a property that has one item, an empty property
-- for the template, plus an active stay with a guest session.
-- ---------------------------------------------------------------------------

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, confirmation_token, recovery_token,
  email_change_token_new, email_change, raw_app_meta_data,
  raw_user_meta_data, created_at, updated_at
)
values
  (
    'f0000000-0000-0000-0000-000000000051',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'admin-obw@test.local',
    extensions.crypt('password', extensions.gen_salt('bf')),
    now(), '', '', '', '', '{}', '{}', now(), now()
  );

insert into public.admins (id, name)
values ('f0000000-0000-0000-0000-000000000051', 'Admin OBW')
on conflict (id) do update set name = excluded.name;

insert into public.properties (id, owner_id, slug, name, timezone)
values
  (
    'f0000000-0000-0000-0000-000000000060',
    'f0000000-0000-0000-0000-000000000051',
    'casa-obw-pgtap', 'Casa OBW', 'UTC'
  ),
  (
    'f0000000-0000-0000-0000-000000000061',
    'f0000000-0000-0000-0000-000000000051',
    'casa-obw-empty', 'Casa OBW empty', 'UTC'
  );

insert into public.knowledge_items
  (id, property_id, type, title, checkin_essential)
values
  (
    'f0000000-0000-0000-0000-000000000071',
    'f0000000-0000-0000-0000-000000000060',
    'rule', 'House rules', false
  );

insert into public.stays (id, property_id, code_hash, check_in, check_out, status)
values
  (
    'f0000000-0000-0000-0000-000000000080',
    'f0000000-0000-0000-0000-000000000060',
    repeat('f', 64), now() - interval '1 day', now() + interval '3 days',
    'active'
  );

insert into public.guest_sessions (id, property_id, stay_id, expires_at)
values
  (
    'f0000000-0000-0000-0000-000000000090',
    'f0000000-0000-0000-0000-000000000060',
    'f0000000-0000-0000-0000-000000000080',
    '2027-02-05T22:00:00Z'
  );

-- ---------------------------------------------------------------------------
-- Column shape.
-- ---------------------------------------------------------------------------

select has_column(
  'public', 'knowledge_items', 'checkin_essential',
  'knowledge_items has checkin_essential'
);

select col_default_is(
  'public', 'knowledge_items', 'checkin_essential', 'false',
  'checkin_essential defaults to false'
);

-- ---------------------------------------------------------------------------
-- The owner can write the flag directly; other roles cannot touch it.
-- ---------------------------------------------------------------------------

select tests.authenticate_as ('f0000000-0000-0000-0000-000000000051');

select lives_ok(
  $$update public.knowledge_items set checkin_essential = true
    where id = 'f0000000-0000-0000-0000-000000000071'$$,
  'owner can update checkin_essential'
);

set local role postgres;

select is(
  (select checkin_essential from public.knowledge_items
    where id = 'f0000000-0000-0000-0000-000000000071'),
  true,
  'the flag persisted'
);

select tests.authenticate_as ('f0000000-0000-0000-0000-000000000051');

select lives_ok(
  $$insert into public.knowledge_items
    (property_id, type, title, checkin_essential)
    values ('f0000000-0000-0000-0000-000000000060',
      'instruction', 'Keys', true)$$,
  'owner can insert checkin_essential'
);

-- ---------------------------------------------------------------------------
-- apply_knowledge_template persists the flag from each item's jsonb.
-- ---------------------------------------------------------------------------

select lives_ok(
  $$select public.apply_knowledge_template(
    'f0000000-0000-0000-0000-000000000061',
    '[]'::jsonb,
    '[
      {"section_key":null,"type":"appliance","title":"Heating",
       "body_md":"","data":{"name":"Heater"},
       "schedule":null,"visibility":"public","checkin_essential":true},
      {"section_key":null,"type":"instruction","title":"Wi-Fi",
       "body_md":"","data":{"steps":["Connect"]},
       "schedule":null,"visibility":"public"}
    ]'::jsonb)$$,
  'owner can apply a template carrying checkin_essential'
);

set local role postgres;

select is(
  (select checkin_essential from public.knowledge_items
    where property_id = 'f0000000-0000-0000-0000-000000000061'
      and title = 'Heating'),
  true,
  'the template flag persisted'
);

select is(
  (select checkin_essential from public.knowledge_items
    where property_id = 'f0000000-0000-0000-0000-000000000061'
      and title = 'Wi-Fi'),
  false,
  'items without the flag default to false'
);

-- ---------------------------------------------------------------------------
-- guest_sessions.wizard_state stays out of reach for anon/authenticated;
-- only the service role writes it (through server actions).
-- ---------------------------------------------------------------------------

select tests.as_anon ();

select throws_ok(
  $$select wizard_state from public.guest_sessions$$,
  '42501',
  null,
  'anon cannot select guest_sessions.wizard_state'
);

select throws_ok(
  $$update public.guest_sessions set wizard_state = '{"v":1,"done":[]}'::jsonb$$,
  '42501',
  null,
  'anon cannot update guest_sessions.wizard_state'
);

select tests.authenticate_as ('f0000000-0000-0000-0000-000000000051');

-- The owner can read its sessions (RLS), but the column-level grant only
-- covers revoked_at, so wizard_state writes still fail.
select is(
  (select count(*)::int from public.guest_sessions
    where id = 'f0000000-0000-0000-0000-000000000090'),
  1,
  'the owner can select its guest session (RLS)'
);

select throws_ok(
  $$update public.guest_sessions set wizard_state = '{"v":1,"done":[]}'::jsonb$$,
  '42501',
  null,
  'authenticated cannot update guest_sessions.wizard_state'
);

select * from finish();
rollback;
