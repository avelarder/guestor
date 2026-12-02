-- Property management: Vault RPCs and column-level grants (issue #8).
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
-- Fixtures: admins A and B with one property each.
-- ---------------------------------------------------------------------------

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, confirmation_token, recovery_token,
  email_change_token_new, email_change, raw_app_meta_data,
  raw_user_meta_data, created_at, updated_at
)
values
  (
    'd0000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'admin-d@test.local',
    extensions.crypt('password', extensions.gen_salt('bf')),
    now(), '', '', '', '', '{}', '{}', now(), now()
  ),
  (
    'e0000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'admin-e@test.local',
    extensions.crypt('password', extensions.gen_salt('bf')),
    now(), '', '', '', '', '{}', '{}', now(), now()
  );

insert into public.admins (id, name)
values
  ('d0000000-0000-0000-0000-000000000001', 'Admin D'),
  ('e0000000-0000-0000-0000-000000000001', 'Admin E')
on conflict (id) do update set name = excluded.name;

insert into public.properties (id, owner_id, slug, name, timezone, wifi_ssid)
values
  (
    'd0000000-0000-0000-0000-000000000010',
    'd0000000-0000-0000-0000-000000000001',
    'casa-d-pgtap', 'Casa D', 'Europe/Madrid', 'CasaDNet'
  ),
  (
    'e0000000-0000-0000-0000-000000000010',
    'e0000000-0000-0000-0000-000000000001',
    'casa-e-pgtap', 'Casa E', 'Europe/Madrid', null
  );

-- ---------------------------------------------------------------------------
-- As owner A: set a password → a vault.secrets row appears.
-- ---------------------------------------------------------------------------

select tests.authenticate_as ('d0000000-0000-0000-0000-000000000001');

select lives_ok(
  $$select public.set_property_wifi_password(
    'd0000000-0000-0000-0000-000000000010', 'first-password')$$,
  'owner can set a wifi password'
);

-- Vault assertions need elevated rights; done as postgres below via savepoints
-- is not possible mid-role, so capture ids now and verify after reset role.

set local role postgres;

select isnt_empty(
  $$select 1 from vault.secrets s
    join public.properties p on p.wifi_secret_id = s.id
    where p.id = 'd0000000-0000-0000-0000-000000000010'$$,
  'setting the password creates a vault.secrets row'
);

select is(
  (select decrypted_secret from vault.decrypted_secrets
    where id = (select wifi_secret_id from public.properties
      where id = 'd0000000-0000-0000-0000-000000000010')),
  'first-password',
  'the stored secret decrypts to the submitted password'
);

-- Replace: same secret id, new value.

select tests.authenticate_as ('d0000000-0000-0000-0000-000000000001');

select lives_ok(
  $$select public.set_property_wifi_password(
    'd0000000-0000-0000-0000-000000000010', 'second-password')$$,
  'owner can replace the wifi password'
);

set local role postgres;

select is(
  (select decrypted_secret from vault.decrypted_secrets
    where id = (select wifi_secret_id from public.properties
      where id = 'd0000000-0000-0000-0000-000000000010')),
  'second-password',
  'replacing updates the same secret'
);

select is(
  (select count(*)::int from vault.secrets s
    join public.properties p on p.wifi_secret_id = s.id
    where p.id = 'd0000000-0000-0000-0000-000000000010'),
  1,
  'still exactly one secret for the property'
);

-- Password length validation (8-63).

select tests.authenticate_as ('d0000000-0000-0000-0000-000000000001');

select throws_ok(
  $$select public.set_property_wifi_password(
    'd0000000-0000-0000-0000-000000000010', 'short')$$,
  '22023',
  null,
  'passwords shorter than 8 chars are rejected'
);

select throws_ok(
  $$select public.set_property_wifi_password(
    'd0000000-0000-0000-0000-000000000010', repeat('x', 64))$$,
  '22023',
  null,
  'passwords longer than 63 chars are rejected'
);

-- Other admin gets 42501 on both RPCs.

select tests.authenticate_as ('e0000000-0000-0000-0000-000000000001');

select throws_ok(
  $$select public.set_property_wifi_password(
    'd0000000-0000-0000-0000-000000000010', 'other-password')$$,
  '42501',
  null,
  'another admin cannot set the wifi password'
);

select throws_ok(
  $$select public.soft_delete_property('d0000000-0000-0000-0000-000000000010')$$,
  '42501',
  null,
  'another admin cannot soft delete the property'
);

-- Anon has no EXECUTE on either function.

select tests.as_anon ();

select throws_ok(
  $$select public.set_property_wifi_password(
    'd0000000-0000-0000-0000-000000000010', 'anon-password')$$,
  '42501',
  null,
  'anon cannot call set_property_wifi_password'
);

-- Back to owner: clear the password → secret deleted, id nulled.

select tests.authenticate_as ('d0000000-0000-0000-0000-000000000001');

select lives_ok(
  $$select public.set_property_wifi_password(
    'd0000000-0000-0000-0000-000000000010', null)$$,
  'owner can clear the wifi password'
);

set local role postgres;

select ok(
  (select wifi_secret_id is null from public.properties
    where id = 'd0000000-0000-0000-0000-000000000010'),
  'clearing nulls wifi_secret_id'
);

select is_empty(
  $$select 1 from vault.secrets
    where name = 'property_wifi_d0000000-0000-0000-0000-000000000010'$$,
  'clearing deletes the vault secret'
);

-- Column-level grants: owner cannot write protected columns directly.

select tests.authenticate_as ('d0000000-0000-0000-0000-000000000001');

select throws_ok(
  $$update public.properties set wifi_secret_id = gen_random_uuid()
    where id = 'd0000000-0000-0000-0000-000000000010'$$,
  '42501',
  null,
  'authenticated cannot update wifi_secret_id directly'
);

select throws_ok(
  $$update public.properties set deleted_at = now()
    where id = 'd0000000-0000-0000-0000-000000000010'$$,
  '42501',
  null,
  'authenticated cannot update deleted_at directly'
);

select throws_ok(
  $$update public.properties set owner_id = 'e0000000-0000-0000-0000-000000000001'
    where id = 'd0000000-0000-0000-0000-000000000010'$$,
  '42501',
  null,
  'authenticated cannot update owner_id directly'
);

select throws_ok(
  $$insert into public.properties (owner_id, slug, name, timezone, wifi_secret_id)
    values ('d0000000-0000-0000-0000-000000000001', 'sneaky-pgtap', 'x', 'UTC',
      gen_random_uuid())$$,
  '42501',
  null,
  'authenticated cannot insert wifi_secret_id'
);

-- Soft delete: stamps deleted_at and removes the secret. Set one first.

select lives_ok(
  $$select public.set_property_wifi_password(
    'd0000000-0000-0000-0000-000000000010', 'third-password')$$,
  'owner can set a password again after clearing'
);

select lives_ok(
  $$select public.soft_delete_property('d0000000-0000-0000-0000-000000000010')$$,
  'owner can soft delete the property'
);

set local role postgres;

select ok(
  (select deleted_at is not null and wifi_secret_id is null
    from public.properties
    where id = 'd0000000-0000-0000-0000-000000000010'),
  'soft delete stamps deleted_at and nulls wifi_secret_id'
);

select is_empty(
  $$select 1 from vault.secrets
    where name = 'property_wifi_d0000000-0000-0000-0000-000000000010'$$,
  'soft delete removes the vault secret'
);

-- RPCs reject soft-deleted properties.

select tests.authenticate_as ('d0000000-0000-0000-0000-000000000001');

select throws_ok(
  $$select public.set_property_wifi_password(
    'd0000000-0000-0000-0000-000000000010', 'zombie-password')$$,
  '42501',
  null,
  'deleted property cannot get a wifi password'
);

select throws_ok(
  $$select public.soft_delete_property('d0000000-0000-0000-0000-000000000010')$$,
  '42501',
  null,
  'deleted property cannot be deleted again'
);

-- Vault tables are not readable by authenticated.

select throws_ok(
  $$select * from vault.secrets$$,
  '42501',
  null,
  'authenticated cannot select vault.secrets'
);

select throws_ok(
  $$select * from vault.decrypted_secrets$$,
  '42501',
  null,
  'authenticated cannot select vault.decrypted_secrets'
);

select * from finish();
rollback;
