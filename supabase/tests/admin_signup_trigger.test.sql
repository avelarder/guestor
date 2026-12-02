-- #7: inserting into auth.users creates exactly one public.admins row via the
-- on_auth_user_created trigger, prefilling name from user metadata.
begin;

create extension if not exists pgtap with schema extensions;

select plan(6);

create schema if not exists tests;

-- full_name metadata wins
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
    'trigger-a@test.local',
    extensions.crypt('password', extensions.gen_salt('bf')),
    now(),
    '',
    '',
    '',
    '',
    '{}',
    '{"full_name":"Full Name","name":"Other Name"}',
    now(),
    now()
  ),
  (
    'd0000000-0000-0000-0000-000000000002',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'trigger-b@test.local',
    extensions.crypt('password', extensions.gen_salt('bf')),
    now(),
    '',
    '',
    '',
    '',
    '{}',
    '{"name":"Just Name"}',
    now(),
    now()
  ),
  (
    'd0000000-0000-0000-0000-000000000003',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'trigger-c@test.local',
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

select is(
  (select count(*)::int from public.admins where id = 'd0000000-0000-0000-0000-000000000001'),
  1,
  'exactly one admins row is created for a new auth user'
);

select is(
  (select name from public.admins where id = 'd0000000-0000-0000-0000-000000000001'),
  'Full Name',
  'full_name metadata prefills name'
);

select is(
  (select name from public.admins where id = 'd0000000-0000-0000-0000-000000000002'),
  'Just Name',
  'name metadata is used when full_name is absent'
);

select is(
  (select name from public.admins where id = 'd0000000-0000-0000-0000-000000000003'),
  null,
  'no metadata leaves name null'
);

-- the function itself is not executable by client roles (security definer,
-- rows are created by the trigger only).
select is(
  has_function_privilege('authenticated', 'public.handle_new_auth_user()', 'execute'),
  false,
  'authenticated cannot execute handle_new_auth_user'
);

select is(
  has_function_privilege('anon', 'public.handle_new_auth_user()', 'execute'),
  false,
  'anon cannot execute handle_new_auth_user'
);

select * from finish();
rollback;
