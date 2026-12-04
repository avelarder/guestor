-- Stay management: check constraints, column grants and the
-- create/regenerate/revoke RPCs (issue #11).
-- Fixtures inserted as postgres; assertions run as authenticated/anon.
begin;

create extension if not exists pgtap with schema extensions;

select plan(27);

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
-- Fixtures: admins F (property in Europe/Madrid, no check-in/out times) and G
-- (UTC). F also has a soft-deleted property. Stay fixtures cover regenerate,
-- revoke, cancelled and expired cases, each with a valid 64-hex code hash.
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
    'casa-f-stays', 'Casa F', 'Europe/Madrid'
  ),
  (
    'a0000000-0000-0000-0000-000000000010',
    'a0000000-0000-0000-0000-000000000001',
    'casa-g-stays', 'Casa G', 'UTC'
  );

insert into public.properties (id, owner_id, slug, name, timezone, deleted_at)
values
  (
    'f0000000-0000-0000-0000-000000000020',
    'f0000000-0000-0000-0000-000000000001',
    'casa-f-deleted', 'Casa F deleted', 'Europe/Madrid', now()
  );

insert into public.stays (
  id, property_id, code_hash, check_in, check_out, status
)
values
  (
    'f0000000-0000-0000-0000-000000000030',
    'f0000000-0000-0000-0000-000000000010',
    repeat('f', 64), '2027-02-01T14:00:00Z', '2027-02-05T10:00:00Z', 'active'
  ),
  (
    'f0000000-0000-0000-0000-000000000031',
    'f0000000-0000-0000-0000-000000000010',
    repeat('c', 64), '2027-02-01T14:00:00Z', '2027-02-05T10:00:00Z',
    'cancelled'
  ),
  (
    'f0000000-0000-0000-0000-000000000032',
    'f0000000-0000-0000-0000-000000000010',
    repeat('e', 64), now() - interval '5 days', now() - interval '1 day',
    'active'
  );

insert into public.guest_sessions (id, property_id, stay_id, expires_at)
values
  (
    'f0000000-0000-0000-0000-000000000041',
    'f0000000-0000-0000-0000-000000000010',
    'f0000000-0000-0000-0000-000000000030',
    '2027-02-05T22:00:00Z'
  ),
  (
    'f0000000-0000-0000-0000-000000000042',
    'f0000000-0000-0000-0000-000000000010',
    'f0000000-0000-0000-0000-000000000030',
    '2027-02-05T22:00:00Z'
  ),
  (
    'f0000000-0000-0000-0000-000000000043',
    'f0000000-0000-0000-0000-000000000010',
    'f0000000-0000-0000-0000-000000000031',
    '2027-02-05T22:00:00Z'
  );

-- One already-revoked session; regenerate/revoke must leave it untouched.
update public.guest_sessions
  set revoked_at = now() - interval '1 hour'
  where id = 'f0000000-0000-0000-0000-000000000042';

create table tests.stay_ids (id uuid);

grant insert, select on tests.stay_ids to authenticated;

-- ---------------------------------------------------------------------------
-- Check constraints run as postgres (bypasses RLS): a plain code, a blank or
-- over-long guest name and a non-E.164 phone are all rejected.
-- ---------------------------------------------------------------------------

select throws_ok(
  $$insert into public.stays (property_id, code_hash, check_in, check_out)
    values ('f0000000-0000-0000-0000-000000000010', '123456',
      '2027-02-01', '2027-02-05')$$,
  '23514',
  null,
  'a plain 6-digit code violates the code_hash check'
);

select throws_ok(
  $$insert into public.stays (property_id, code_hash, check_in, check_out,
      guest_name)
    values ('f0000000-0000-0000-0000-000000000010', repeat('d', 64),
      '2027-02-01', '2027-02-05', '   ')$$,
  '23514',
  null,
  'a blank guest name violates the guest_name check'
);

select throws_ok(
  $$insert into public.stays (property_id, code_hash, check_in, check_out,
      guest_name)
    values ('f0000000-0000-0000-0000-000000000010', repeat('d', 64),
      '2027-02-01', '2027-02-05', repeat('x', 101))$$,
  '23514',
  null,
  'a 101-char guest name violates the guest_name check'
);

select throws_ok(
  $$insert into public.stays (property_id, code_hash, check_in, check_out,
      guest_phone)
    values ('f0000000-0000-0000-0000-000000000010', repeat('d', 64),
      '2027-02-01', '2027-02-05', '600 123 456')$$,
  '23514',
  null,
  'a non-E.164 guest phone violates the guest_phone check'
);

-- ---------------------------------------------------------------------------
-- Column grants: authenticated cannot write stays directly.
-- ---------------------------------------------------------------------------

select tests.authenticate_as ('f0000000-0000-0000-0000-000000000001');

select throws_ok(
  $$insert into public.stays (property_id, code_hash, check_in, check_out)
    values ('f0000000-0000-0000-0000-000000000010', repeat('d', 64),
      '2027-02-01', '2027-02-05')$$,
  '42501',
  null,
  'authenticated cannot insert stays directly'
);

select throws_ok(
  $$update public.stays set guest_name = 'x'
    where id = 'f0000000-0000-0000-0000-000000000030'$$,
  '42501',
  null,
  'authenticated cannot update stays directly'
);

-- ---------------------------------------------------------------------------
-- create_stay: timezone conversion with the 15:00/11:00 defaults.
-- 2027-01-10 15:00 Europe/Madrid (CET, +1) = 14:00Z; 11:00 -> 10:00Z.
-- ---------------------------------------------------------------------------

insert into tests.stay_ids
select public.create_stay(
  'f0000000-0000-0000-0000-000000000010',
  '2027-01-10', '2027-01-14',
  'Ana', '+34600123456',
  repeat('a', 64)
);

select is(
  (select check_in from public.stays where id = (select id from tests.stay_ids)),
  '2027-01-10T14:00:00Z'::timestamptz,
  'check-in is 15:00 Madrid local time stored as 14:00Z'
);

select is(
  (select check_out from public.stays where id = (select id from tests.stay_ids)),
  '2027-01-14T10:00:00Z'::timestamptz,
  'check-out is 11:00 Madrid local time stored as 10:00Z'
);

select is(
  (select source::text from public.stays
    where id = (select id from tests.stay_ids)),
  'manual',
  'the stay source is manual'
);

select is(
  (select status::text from public.stays
    where id = (select id from tests.stay_ids)),
  'active',
  'the stay status is active'
);

-- Date validation.

select throws_ok(
  $$select public.create_stay(
    'f0000000-0000-0000-0000-000000000010',
    '2027-03-05', '2027-03-05', null, null, repeat('b', 64))$$,
  '22023',
  null,
  'check-out on the same day is rejected'
);

select throws_ok(
  $$select public.create_stay(
    'f0000000-0000-0000-0000-000000000010',
    '2027-01-01', '2028-01-02', null, null, repeat('b', 64))$$,
  '22023',
  null,
  'more than 365 nights is rejected'
);

select throws_ok(
  $$select public.create_stay(
    'f0000000-0000-0000-0000-000000000010',
    '2020-01-10', '2020-01-14', null, null, repeat('b', 64))$$,
  '22023',
  null,
  'a check-out in the past is rejected'
);

-- Uniqueness of the code hash among active stays.

select throws_ok(
  $$select public.create_stay(
    'f0000000-0000-0000-0000-000000000010',
    '2027-03-01', '2027-03-05', null, null, repeat('f', 64))$$,
  '23505',
  null,
  'a duplicate active code hash raises 23505'
);

select lives_ok(
  $$select public.create_stay(
    'f0000000-0000-0000-0000-000000000010',
    '2027-03-01', '2027-03-05', null, null, repeat('c', 64))$$,
  'a hash already used by a cancelled stay is allowed'
);

-- Ownership and property checks.

select tests.authenticate_as ('a0000000-0000-0000-0000-000000000001');

select throws_ok(
  $$select public.create_stay(
    'f0000000-0000-0000-0000-000000000010',
    '2027-03-01', '2027-03-05', null, null, repeat('b', 64))$$,
  '42501',
  null,
  'another admin cannot create a stay for the property'
);

select tests.authenticate_as ('f0000000-0000-0000-0000-000000000001');

select throws_ok(
  $$select public.create_stay(
    'f0000000-0000-0000-0000-000000000020',
    '2027-03-01', '2027-03-05', null, null, repeat('b', 64))$$,
  '42501',
  null,
  'a deleted property is rejected'
);

select tests.as_anon ();

select throws_ok(
  $$select public.create_stay(
    'f0000000-0000-0000-0000-000000000010',
    '2027-03-01', '2027-03-05', null, null, repeat('b', 64))$$,
  '42501',
  null,
  'anon cannot execute create_stay'
);

-- ---------------------------------------------------------------------------
-- regenerate_stay_code: changes the hash and revokes open sessions.
-- ---------------------------------------------------------------------------

select tests.authenticate_as ('f0000000-0000-0000-0000-000000000001');

select lives_ok(
  $$select public.regenerate_stay_code(
    'f0000000-0000-0000-0000-000000000030', repeat('0', 64))$$,
  'owner can regenerate the code'
);

select is(
  (select code_hash from public.stays
    where id = 'f0000000-0000-0000-0000-000000000030'),
  repeat('0', 64),
  'the code hash was replaced'
);

select is(
  (select count(*)::int from public.guest_sessions
    where stay_id = 'f0000000-0000-0000-0000-000000000030'
      and revoked_at is null),
  0,
  'regenerating revokes all open guest sessions'
);

select throws_ok(
  $$select public.regenerate_stay_code(
    'f0000000-0000-0000-0000-000000000031', repeat('1', 64))$$,
  '22023',
  null,
  'a cancelled stay cannot be regenerated'
);

select throws_ok(
  $$select public.regenerate_stay_code(
    'f0000000-0000-0000-0000-000000000032', repeat('1', 64))$$,
  '22023',
  null,
  'a stay past check-out + 12h cannot be regenerated'
);

-- ---------------------------------------------------------------------------
-- revoke_stay: cancels, revokes sessions, is idempotent.
-- ---------------------------------------------------------------------------

select lives_ok(
  $$select public.revoke_stay(
    'f0000000-0000-0000-0000-000000000030')$$,
  'owner can revoke a stay'
);

select is(
  (select status::text from public.stays
    where id = 'f0000000-0000-0000-0000-000000000030'),
  'cancelled',
  'the stay is cancelled'
);

select lives_ok(
  $$select public.revoke_stay(
    'f0000000-0000-0000-0000-000000000030')$$,
  'revoking a cancelled stay is a no-op'
);

select tests.authenticate_as ('a0000000-0000-0000-0000-000000000001');

select throws_ok(
  $$select public.revoke_stay(
    'f0000000-0000-0000-0000-000000000031')$$,
  '42501',
  null,
  'another admin cannot revoke the stay'
);

select * from finish();
rollback;
