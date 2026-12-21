-- get_own_property_wifi_password (issue #18): the owner reads the decrypted
-- Vault secret; other admins, deleted properties and anon get nothing.
begin;

create extension if not exists pgtap with schema extensions;

select plan(5);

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
-- Fixtures: two owners; owner A has a property with a Vault secret.
-- ---------------------------------------------------------------------------

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, confirmation_token, recovery_token,
  email_change_token_new, email_change, raw_app_meta_data,
  raw_user_meta_data, created_at, updated_at
)
values
  (
    'f0000000-0000-0000-0000-000000000101',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'qr-owner@test.local',
    extensions.crypt('password', extensions.gen_salt('bf')),
    now(), '', '', '', '', '{}', '{}', now(), now()
  ),
  (
    'f0000000-0000-0000-0000-000000000102',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'qr-other@test.local',
    extensions.crypt('password', extensions.gen_salt('bf')),
    now(), '', '', '', '', '{}', '{}', now(), now()
  );

insert into public.admins (id, name)
values
  ('f0000000-0000-0000-0000-000000000101', 'QR Owner'),
  ('f0000000-0000-0000-0000-000000000102', 'QR Other')
on conflict (id) do update set name = excluded.name;

insert into public.properties (id, owner_id, slug, name, timezone, wifi_ssid)
values (
  'f0000000-0000-0000-0000-000000000110',
  'f0000000-0000-0000-0000-000000000101',
  'casa-qr-pgtap', 'Casa QR', 'UTC', 'CasaQRNet'
);

select tests.authenticate_as ('f0000000-0000-0000-0000-000000000101');

select lives_ok(
  $$select public.set_property_wifi_password(
    'f0000000-0000-0000-0000-000000000110', 'qr-secret')$$,
  'fixture: owner sets a wifi password'
);

-- ---------------------------------------------------------------------------
-- anon has no EXECUTE on the function.
-- ---------------------------------------------------------------------------

select tests.as_anon ();

select throws_ok(
  $$select public.get_own_property_wifi_password(
    'f0000000-0000-0000-0000-000000000110')$$,
  '42501',
  null,
  'anon cannot call get_own_property_wifi_password'
);

-- ---------------------------------------------------------------------------
-- The owner gets the plaintext; another admin gets null.
-- ---------------------------------------------------------------------------

select tests.authenticate_as ('f0000000-0000-0000-0000-000000000101');

select is(
  public.get_own_property_wifi_password(
    'f0000000-0000-0000-0000-000000000110'),
  'qr-secret',
  'the owner gets the decrypted password'
);

select tests.authenticate_as ('f0000000-0000-0000-0000-000000000102');

select is(
  public.get_own_property_wifi_password(
    'f0000000-0000-0000-0000-000000000110'),
  null,
  'another admin gets null'
);

-- A deleted property returns null even to its owner.
set local role postgres;

update public.properties
  set deleted_at = now()
  where id = 'f0000000-0000-0000-0000-000000000110';

select tests.authenticate_as ('f0000000-0000-0000-0000-000000000101');

select is(
  public.get_own_property_wifi_password(
    'f0000000-0000-0000-0000-000000000110'),
  null,
  'a deleted property returns null'
);

select * from finish();
rollback;
