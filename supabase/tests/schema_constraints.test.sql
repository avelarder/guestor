-- pgTAP coverage of the #3 schema constraints deferred to #4.
begin;

create extension if not exists pgtap with schema extensions;

select plan(14);

-- Fixtures: one admin with two properties, plus the rows needed for FK tests.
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
  'c0000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000000',
  'authenticated',
  'authenticated',
  'admin-c@test.local',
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
values ('c0000000-0000-0000-0000-000000000001', 'Admin C')
on conflict (id) do update set name = excluded.name;

insert into public.properties (id, owner_id, slug, name, timezone)
values
  (
    'c0000000-0000-0000-0000-000000000010',
    'c0000000-0000-0000-0000-000000000001',
    'casa-c1-pgtap',
    'Casa C1',
    'Europe/Madrid'
  ),
  (
    'c0000000-0000-0000-0000-000000000011',
    'c0000000-0000-0000-0000-000000000001',
    'casa-c2-pgtap',
    'Casa C2',
    'Europe/Madrid'
  );

insert into public.sections (id, property_id, name, kind)
values (
  'c0000000-0000-0000-0000-000000000012',
  'c0000000-0000-0000-0000-000000000010',
  'C section',
  'inside'
);

insert into public.stays (id, property_id, code_hash, check_in, check_out)
values (
  'c0000000-0000-0000-0000-000000000013',
  'c0000000-0000-0000-0000-000000000010',
  repeat('c', 64),
  now() - interval '1 day',
  now() + interval '2 days'
);

-- 1. slug unique even when the existing row is soft-deleted.
update public.properties
set deleted_at = now()
where id = 'c0000000-0000-0000-0000-000000000011';

select throws_ok(
  $$insert into public.properties (owner_id, slug, name, timezone)
    values ('c0000000-0000-0000-0000-000000000001', 'casa-c2-pgtap', 'dup', 'UTC')$$,
  '23505',
  null,
  'properties.slug is unique even against soft-deleted rows'
);

-- 2. Active code_hash is unique per property.
select throws_ok(
  $$insert into public.stays (property_id, code_hash, check_in, check_out)
    values ('c0000000-0000-0000-0000-000000000010', repeat('c', 64), now(), now() + interval '1 day')$$,
  '23505',
  null,
  'stays.code_hash is unique per property while active'
);

-- 3. The same active code_hash is allowed on another property.
select lives_ok(
  $$insert into public.stays (property_id, code_hash, check_in, check_out)
    values ('c0000000-0000-0000-0000-000000000011', repeat('c', 64), now(), now() + interval '1 day')$$,
  'stays.code_hash may repeat on a different property'
);

-- 4. Once the stay is cancelled the code_hash is free again on that property.
update public.stays
set status = 'cancelled'
where id = 'c0000000-0000-0000-0000-000000000013';

select lives_ok(
  $$insert into public.stays (property_id, code_hash, check_in, check_out)
    values ('c0000000-0000-0000-0000-000000000010', repeat('c', 64), now(), now() + interval '1 day')$$,
  'stays.code_hash is reusable after the active stay is cancelled'
);

-- 5/6. Composite FK mismatches: a stay from P1 cannot back rows filed under P2.
select throws_ok(
  $$insert into public.guest_sessions (property_id, stay_id, expires_at)
    values ('c0000000-0000-0000-0000-000000000011', 'c0000000-0000-0000-0000-000000000013', now() + interval '1 day')$$,
  '23503',
  null,
  'guest_sessions cannot reference a stay from another property'
);

select throws_ok(
  $$insert into public.conversations (property_id, stay_id, kind)
    values ('c0000000-0000-0000-0000-000000000011', 'c0000000-0000-0000-0000-000000000013', 'ai')$$,
  '23503',
  null,
  'conversations cannot reference a stay from another property'
);

-- 7. Hard delete of a property with children fails (ON DELETE RESTRICT).
select throws_ok(
  $$delete from public.properties where id = 'c0000000-0000-0000-0000-000000000010'$$,
  '23503',
  null,
  'hard delete of a property with children fails'
);

-- 8. updated_at is bumped on UPDATE even if the statement sets an old value.
update public.properties
set updated_at = '2000-01-01'::timestamptz
where id = 'c0000000-0000-0000-0000-000000000010';

select ok(
  (
    select updated_at > '2000-01-01'::timestamptz
    from public.properties
    where id = 'c0000000-0000-0000-0000-000000000010'
  ),
  'updated_at is overwritten by the trigger on UPDATE'
);

-- 9. tsv is a generated column fed by content.
insert into public.knowledge_chunks (
  id,
  property_id,
  source_type,
  source_id,
  chunk_index,
  content,
  content_hash,
  visibility
)
values (
  'c0000000-0000-0000-0000-000000000014',
  'c0000000-0000-0000-0000-000000000010',
  'item',
  'c0000000-0000-0000-0000-000000000012',
  0,
  'hello world',
  'hash-hello',
  'public'
);

select is(
  (select tsv from public.knowledge_chunks where id = 'c0000000-0000-0000-0000-000000000014'),
  to_tsvector('simple', 'hello world'),
  'knowledge_chunks.tsv is generated from content'
);

-- 10/11. feedback.rating must be between 1 and 5.
select throws_ok(
  $$insert into public.feedback (property_id, stay_id, rating)
    values ('c0000000-0000-0000-0000-000000000010', 'c0000000-0000-0000-0000-000000000013', 0)$$,
  '23514',
  null,
  'feedback.rating = 0 is rejected'
);

select throws_ok(
  $$insert into public.feedback (property_id, stay_id, rating)
    values ('c0000000-0000-0000-0000-000000000010', 'c0000000-0000-0000-0000-000000000013', 6)$$,
  '23514',
  null,
  'feedback.rating = 6 is rejected'
);

-- 12. messages.confidence must be within [0, 1].
insert into public.conversations (id, property_id, stay_id, kind)
values (
  'c0000000-0000-0000-0000-000000000015',
  'c0000000-0000-0000-0000-000000000010',
  'c0000000-0000-0000-0000-000000000013',
  'ai'
);

select throws_ok(
  $$insert into public.messages (property_id, conversation_id, role, content, confidence)
    values ('c0000000-0000-0000-0000-000000000010', 'c0000000-0000-0000-0000-000000000015', 'assistant', 'x', 1.5)$$,
  '23514',
  null,
  'messages.confidence above 1 is rejected'
);

-- 13. ai_usage.month must be the first day of a month.
select throws_ok(
  $$insert into public.ai_usage (property_id, month)
    values ('c0000000-0000-0000-0000-000000000010', '2026-01-15')$$,
  '23514',
  null,
  'ai_usage.month must be the first of the month'
);

-- 14. stays.check_out must be after check_in.
select throws_ok(
  $$insert into public.stays (property_id, code_hash, check_in, check_out)
    values ('c0000000-0000-0000-0000-000000000010', repeat('b', 64), now(), now())$$,
  '23514',
  null,
  'stays.check_out <= check_in is rejected'
);

select * from finish();

rollback;
