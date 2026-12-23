-- Unanswered questions (issue #22): owner-only select, restricted
-- authenticated writes (resolved_item_id only), no anon access.
begin;

create extension if not exists pgtap with schema extensions;

select plan(6);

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
-- Fixtures: two admins with one property, stay and open question each.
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
    'c0000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'admin-u@test.local',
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
    'c0000000-0000-0000-0000-000000000002',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'admin-u2@test.local',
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
  ('c0000000-0000-0000-0000-000000000001', 'Admin U'),
  ('c0000000-0000-0000-0000-000000000002', 'Admin U2')
on conflict (id) do update set name = excluded.name;

insert into public.properties (id, owner_id, slug, name, timezone)
values
  (
    'c0000000-0000-0000-0000-000000000010',
    'c0000000-0000-0000-0000-000000000001',
    'casa-u-pgtap',
    'Casa U',
    'Europe/Madrid'
  ),
  (
    'c0000000-0000-0000-0000-000000000020',
    'c0000000-0000-0000-0000-000000000002',
    'casa-u2-pgtap',
    'Casa U2',
    'Europe/Madrid'
  );

insert into public.sections (id, property_id, name, kind)
values
  ('c0000000-0000-0000-0000-000000000011', 'c0000000-0000-0000-0000-000000000010', 'U section', 'inside');

insert into public.knowledge_items (id, property_id, section_id, type, title)
values
  ('c0000000-0000-0000-0000-000000000012', 'c0000000-0000-0000-0000-000000000010', 'c0000000-0000-0000-0000-000000000011', 'faq', 'U item');

insert into public.stays (
  id,
  property_id,
  code_hash,
  check_in,
  check_out,
  source,
  status
)
values
  ('c0000000-0000-0000-0000-000000000016', 'c0000000-0000-0000-0000-000000000010', repeat('c', 64), now() - interval '1 day', now() + interval '2 days', 'manual', 'active'),
  ('c0000000-0000-0000-0000-000000000026', 'c0000000-0000-0000-0000-000000000020', repeat('d', 64), now() - interval '1 day', now() + interval '2 days', 'manual', 'active');

insert into public.unanswered_questions (id, property_id, stay_id, question, locale)
values
  ('c0000000-0000-0000-0000-000000000022', 'c0000000-0000-0000-0000-000000000010', 'c0000000-0000-0000-0000-000000000016', 'u question', 'en'),
  ('c0000000-0000-0000-0000-000000000032', 'c0000000-0000-0000-0000-000000000020', 'c0000000-0000-0000-0000-000000000026', 'u2 question', 'en');

-- ---------------------------------------------------------------------------
-- RLS: owners see only their own property's questions.
-- ---------------------------------------------------------------------------

select tests.authenticate_as ('c0000000-0000-0000-0000-000000000001');

select is(
  (select count(*)::int from public.unanswered_questions
    where property_id = 'c0000000-0000-0000-0000-000000000010'),
  1,
  'owner U sees own unanswered question'
);

select is(
  (select count(*)::int from public.unanswered_questions
    where property_id = 'c0000000-0000-0000-0000-000000000020'),
  0,
  'owner U sees none of U2''s unanswered questions'
);

-- ---------------------------------------------------------------------------
-- authenticated cannot insert or edit the question; it can only resolve.
-- ---------------------------------------------------------------------------

select throws_ok(
  $$insert into public.unanswered_questions (property_id, stay_id, question, locale)
    values ('c0000000-0000-0000-0000-000000000010', 'c0000000-0000-0000-0000-000000000016', 'x', 'en')$$,
  '42501',
  null,
  'authenticated cannot insert unanswered_questions'
);

select throws_ok(
  $$update public.unanswered_questions set question = 'x'
    where id = 'c0000000-0000-0000-0000-000000000022'$$,
  '42501',
  null,
  'authenticated cannot update the question column'
);

select lives_ok(
  $$update public.unanswered_questions set resolved_item_id = 'c0000000-0000-0000-0000-000000000012'
    where id = 'c0000000-0000-0000-0000-000000000022'$$,
  'owner U can set resolved_item_id on own row'
);

-- ---------------------------------------------------------------------------
-- anon has no grant at all.
-- ---------------------------------------------------------------------------

select tests.as_anon ();

select throws_ok(
  $$select * from public.unanswered_questions$$,
  '42501',
  null,
  'anon SELECT denied: unanswered_questions'
);

select * from finish();
rollback;
