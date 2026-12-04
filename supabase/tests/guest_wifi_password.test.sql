-- get_guest_wifi_password (issue #13): service_role only, returns the
-- decrypted Vault secret, null for deleted properties and missing secrets.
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

create function tests.as_service_role ()
returns void
language plpgsql
as $$
begin
  execute 'set local role service_role';
  perform set_config(
    'request.jwt.claims',
    json_build_object('role', 'service_role')::text,
    true
  );
end;
$$;

grant execute on all functions in schema tests to authenticated, anon;

-- ---------------------------------------------------------------------------
-- Fixtures: one owner with two properties, one with a Vault secret.
-- ---------------------------------------------------------------------------

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, confirmation_token, recovery_token,
  email_change_token_new, email_change, raw_app_meta_data,
  raw_user_meta_data, created_at, updated_at
)
values (
  'f0000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'admin-f@test.local',
  extensions.crypt('password', extensions.gen_salt('bf')),
  now(), '', '', '', '', '{}', '{}', now(), now()
);

insert into public.admins (id, name)
values ('f0000000-0000-0000-0000-000000000001', 'Admin F')
on conflict (id) do update set name = excluded.name;

insert into public.properties (id, owner_id, slug, name, timezone, wifi_ssid)
values
  (
    'f0000000-0000-0000-0000-000000000010',
    'f0000000-0000-0000-0000-000000000001',
    'casa-f-pgtap', 'Casa F', 'UTC', 'CasaFNet'
  ),
  (
    'f0000000-0000-0000-0000-000000000020',
    'f0000000-0000-0000-0000-000000000001',
    'casa-g-pgtap', 'Casa G', 'UTC', null
  );

select tests.authenticate_as ('f0000000-0000-0000-0000-000000000001');

select lives_ok(
  $$select public.set_property_wifi_password(
    'f0000000-0000-0000-0000-000000000010', 'guest-password')$$,
  'fixture: owner sets a wifi password'
);

-- ---------------------------------------------------------------------------
-- anon and authenticated have no EXECUTE on the function.
-- ---------------------------------------------------------------------------

select tests.as_anon ();

select throws_ok(
  $$select public.get_guest_wifi_password(
    'f0000000-0000-0000-0000-000000000010')$$,
  '42501',
  null,
  'anon cannot call get_guest_wifi_password'
);

select tests.authenticate_as ('f0000000-0000-0000-0000-000000000001');

select throws_ok(
  $$select public.get_guest_wifi_password(
    'f0000000-0000-0000-0000-000000000010')$$,
  '42501',
  null,
  'authenticated cannot call get_guest_wifi_password'
);

-- ---------------------------------------------------------------------------
-- service_role gets the decrypted password.
-- ---------------------------------------------------------------------------

select tests.as_service_role ();

select is(
  public.get_guest_wifi_password('f0000000-0000-0000-0000-000000000010'),
  'guest-password',
  'service_role gets the decrypted password'
);

select is(
  public.get_guest_wifi_password('f0000000-0000-0000-0000-000000000020'),
  null,
  'a property without a password returns null'
);

-- A deleted property returns null even though the secret may still exist.
set local role postgres;

update public.properties
  set deleted_at = now()
  where id = 'f0000000-0000-0000-0000-000000000010';

select tests.as_service_role ();

select is(
  public.get_guest_wifi_password('f0000000-0000-0000-0000-000000000010'),
  null,
  'a deleted property returns null'
);

select * from finish();
rollback;
