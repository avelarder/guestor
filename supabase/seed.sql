-- Minimal local seed data (issue #3). All UUIDs are fixed for determinism.
-- Local dev login: admin@example.test / password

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
values (
  '00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000000',
  'authenticated',
  'authenticated',
  'admin@example.test',
  extensions.crypt('password', extensions.gen_salt('bf')),
  now(),
  '',
  '',
  '',
  '',
  '{"provider":"email","providers":["email"]}',
  '{}',
  now(),
  now()
);

insert into public.admins (id, name)
values ('00000000-0000-0000-0000-000000000001', 'Demo Admin')
on conflict (id) do update set name = excluded.name;

insert into public.properties (id, owner_id, slug, name, timezone, city)
values (
  '00000000-0000-0000-0000-000000000101',
  '00000000-0000-0000-0000-000000000001',
  'demo-casa-7k2m',
  'Demo Casa',
  'Europe/Madrid',
  'Madrid'
);

insert into public.sections (id, property_id, name, kind, position)
values
  ('00000000-0000-0000-0000-000000000102', '00000000-0000-0000-0000-000000000101', 'Kitchen', 'inside', 0),
  ('00000000-0000-0000-0000-000000000103', '00000000-0000-0000-0000-000000000101', 'Terrace', 'outside', 1);

insert into public.knowledge_items (id, property_id, section_id, type, title, body_md, visibility)
values
  (
    '00000000-0000-0000-0000-000000000104',
    '00000000-0000-0000-0000-000000000101',
    '00000000-0000-0000-0000-000000000102',
    'appliance',
    'Coffee machine',
    'The coffee machine takes standard pods.',
    'public'
  ),
  (
    '00000000-0000-0000-0000-000000000105',
    '00000000-0000-0000-0000-000000000101',
    '00000000-0000-0000-0000-000000000103',
    'instruction',
    'Terrace door code',
    'The terrace door code is 4321.',
    'stay_only'
  );

insert into public.stays (
  id,
  property_id,
  code_hash,
  check_in,
  check_out,
  guest_name,
  source,
  status
)
values (
  '00000000-0000-0000-0000-000000000106',
  '00000000-0000-0000-0000-000000000101',
  'placeholder-hash-replaced-in-11',
  now() - interval '1 day',
  now() + interval '3 days',
  'Demo Guest',
  'manual',
  'active'
);
