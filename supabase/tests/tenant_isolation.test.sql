-- Tenant isolation: admin A can never see or change admin B's rows (issue #4).
-- Fixtures are inserted as postgres; assertions run as role authenticated/anon
-- via JWT claims, exactly like PostgREST does.
begin;

create extension if not exists pgtap with schema extensions;

select plan(162);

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
-- Fixtures: admins A and B, one property each, one row per table per property.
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
    'a0000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'admin-a@test.local',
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
    'b0000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'admin-b@test.local',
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
  ('a0000000-0000-0000-0000-000000000001', 'Admin A'),
  ('b0000000-0000-0000-0000-000000000001', 'Admin B')
on conflict (id) do update set name = excluded.name;

insert into public.properties (id, owner_id, slug, name, timezone)
values
  (
    'a0000000-0000-0000-0000-000000000010',
    'a0000000-0000-0000-0000-000000000001',
    'casa-a-pgtap',
    'Casa A',
    'Europe/Madrid'
  ),
  (
    'b0000000-0000-0000-0000-000000000010',
    'b0000000-0000-0000-0000-000000000001',
    'casa-b-pgtap',
    'Casa B',
    'Europe/Madrid'
  );

insert into public.sections (id, property_id, name, kind)
values
  ('a0000000-0000-0000-0000-000000000011', 'a0000000-0000-0000-0000-000000000010', 'A section', 'inside'),
  ('b0000000-0000-0000-0000-000000000011', 'b0000000-0000-0000-0000-000000000010', 'B section', 'inside');

insert into public.knowledge_items (id, property_id, section_id, type, title)
values
  ('a0000000-0000-0000-0000-000000000012', 'a0000000-0000-0000-0000-000000000010', 'a0000000-0000-0000-0000-000000000011', 'faq', 'A item'),
  ('b0000000-0000-0000-0000-000000000012', 'b0000000-0000-0000-0000-000000000010', 'b0000000-0000-0000-0000-000000000011', 'faq', 'B item');

insert into public.media_assets (id, property_id, section_id, kind, storage_path)
values
  ('a0000000-0000-0000-0000-000000000013', 'a0000000-0000-0000-0000-000000000010', 'a0000000-0000-0000-0000-000000000011', 'image', 'a0000000-0000-0000-0000-000000000010/a.jpg'),
  ('b0000000-0000-0000-0000-000000000013', 'b0000000-0000-0000-0000-000000000010', 'b0000000-0000-0000-0000-000000000011', 'image', 'b0000000-0000-0000-0000-000000000010/b.jpg');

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
values
  ('a0000000-0000-0000-0000-000000000014', 'a0000000-0000-0000-0000-000000000010', 'item', 'a0000000-0000-0000-0000-000000000012', 0, 'a chunk', 'hash-a', 'public'),
  ('b0000000-0000-0000-0000-000000000014', 'b0000000-0000-0000-0000-000000000010', 'item', 'b0000000-0000-0000-0000-000000000012', 0, 'b chunk', 'hash-b', 'public');

insert into public.translations (
  id,
  property_id,
  entity_type,
  entity_id,
  locale,
  source_hash,
  content
)
values
  ('a0000000-0000-0000-0000-000000000015', 'a0000000-0000-0000-0000-000000000010', 'knowledge_items', 'a0000000-0000-0000-0000-000000000012', 'es', 'hash-a', '{}'),
  ('b0000000-0000-0000-0000-000000000015', 'b0000000-0000-0000-0000-000000000010', 'knowledge_items', 'b0000000-0000-0000-0000-000000000012', 'es', 'hash-b', '{}');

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
  ('a0000000-0000-0000-0000-000000000016', 'a0000000-0000-0000-0000-000000000010', repeat('a', 64), now() - interval '1 day', now() + interval '2 days', 'manual', 'active'),
  ('b0000000-0000-0000-0000-000000000016', 'b0000000-0000-0000-0000-000000000010', repeat('b', 64), now() - interval '1 day', now() + interval '2 days', 'manual', 'active');

insert into public.ical_feeds (id, property_id, url_secret_id, provider)
values
  ('a0000000-0000-0000-0000-000000000017', 'a0000000-0000-0000-0000-000000000010', 'a0000000-0000-0000-0000-00000000aa17', 'airbnb'),
  ('b0000000-0000-0000-0000-000000000017', 'b0000000-0000-0000-0000-000000000010', 'b0000000-0000-0000-0000-00000000bb17', 'airbnb');

insert into public.guest_sessions (id, property_id, stay_id, expires_at)
values
  ('a0000000-0000-0000-0000-000000000018', 'a0000000-0000-0000-0000-000000000010', 'a0000000-0000-0000-0000-000000000016', now() + interval '1 day'),
  ('b0000000-0000-0000-0000-000000000018', 'b0000000-0000-0000-0000-000000000010', 'b0000000-0000-0000-0000-000000000016', now() + interval '1 day');

insert into public.conversations (id, property_id, stay_id, kind)
values
  ('a0000000-0000-0000-0000-000000000019', 'a0000000-0000-0000-0000-000000000010', 'a0000000-0000-0000-0000-000000000016', 'ai'),
  ('b0000000-0000-0000-0000-000000000019', 'b0000000-0000-0000-0000-000000000010', 'b0000000-0000-0000-0000-000000000016', 'ai');

insert into public.messages (id, property_id, conversation_id, role, content)
values
  ('a0000000-0000-0000-0000-000000000020', 'a0000000-0000-0000-0000-000000000010', 'a0000000-0000-0000-0000-000000000019', 'assistant', 'a message'),
  ('b0000000-0000-0000-0000-000000000020', 'b0000000-0000-0000-0000-000000000010', 'b0000000-0000-0000-0000-000000000019', 'assistant', 'b message');

insert into public.feedback (id, property_id, stay_id, section_id, rating)
values
  ('a0000000-0000-0000-0000-000000000021', 'a0000000-0000-0000-0000-000000000010', 'a0000000-0000-0000-0000-000000000016', 'a0000000-0000-0000-0000-000000000011', 5),
  ('b0000000-0000-0000-0000-000000000021', 'b0000000-0000-0000-0000-000000000010', 'b0000000-0000-0000-0000-000000000016', 'b0000000-0000-0000-0000-000000000011', 4);

insert into public.unanswered_questions (id, property_id, stay_id, question, locale)
values
  ('a0000000-0000-0000-0000-000000000022', 'a0000000-0000-0000-0000-000000000010', 'a0000000-0000-0000-0000-000000000016', 'a question', 'en'),
  ('b0000000-0000-0000-0000-000000000022', 'b0000000-0000-0000-0000-000000000010', 'b0000000-0000-0000-0000-000000000016', 'b question', 'en');

insert into public.notifications (id, admin_id, channel, event)
values
  ('a0000000-0000-0000-0000-000000000023', 'a0000000-0000-0000-0000-000000000001', 'whatsapp', 'host_message'),
  ('b0000000-0000-0000-0000-000000000023', 'b0000000-0000-0000-0000-000000000001', 'whatsapp', 'host_message');

insert into public.ai_usage (id, property_id, month, tokens_in)
values
  ('a0000000-0000-0000-0000-000000000024', 'a0000000-0000-0000-0000-000000000010', '2026-01-01', 10),
  ('b0000000-0000-0000-0000-000000000024', 'b0000000-0000-0000-0000-000000000010', '2026-01-01', 20);

-- ---------------------------------------------------------------------------
-- SELECT isolation: A sees none of B's rows and all of A's rows.
-- ---------------------------------------------------------------------------

select tests.authenticate_as ('a0000000-0000-0000-0000-000000000001');

select is_empty(
  $$select 1 from public.admins where id = 'b0000000-0000-0000-0000-000000000001'$$,
  'admins: A cannot see B'
);
select isnt_empty(
  $$select 1 from public.admins where id = 'a0000000-0000-0000-0000-000000000001'$$,
  'admins: A sees own row'
);
select is_empty(
  $$select 1 from public.properties where owner_id = 'b0000000-0000-0000-0000-000000000001'$$,
  'properties: A cannot see B rows'
);
select isnt_empty(
  $$select 1 from public.properties where owner_id = 'a0000000-0000-0000-0000-000000000001'$$,
  'properties: A sees own rows'
);
select is_empty(
  $$select 1 from public.notifications where admin_id = 'b0000000-0000-0000-0000-000000000001'$$,
  'notifications: A cannot see B rows'
);
select isnt_empty(
  $$select 1 from public.notifications where admin_id = 'a0000000-0000-0000-0000-000000000001'$$,
  'notifications: A sees own rows'
);
select is_empty(
  $$select 1 from public.sections where property_id = 'b0000000-0000-0000-0000-000000000010'$$,
  'sections: A cannot see B rows'
);
select isnt_empty(
  $$select 1 from public.sections where property_id = 'a0000000-0000-0000-0000-000000000010'$$,
  'sections: A sees own rows'
);
select is_empty(
  $$select 1 from public.knowledge_items where property_id = 'b0000000-0000-0000-0000-000000000010'$$,
  'knowledge_items: A cannot see B rows'
);
select isnt_empty(
  $$select 1 from public.knowledge_items where property_id = 'a0000000-0000-0000-0000-000000000010'$$,
  'knowledge_items: A sees own rows'
);
select is_empty(
  $$select 1 from public.knowledge_chunks where property_id = 'b0000000-0000-0000-0000-000000000010'$$,
  'knowledge_chunks: A cannot see B rows'
);
select isnt_empty(
  $$select 1 from public.knowledge_chunks where property_id = 'a0000000-0000-0000-0000-000000000010'$$,
  'knowledge_chunks: A sees own rows'
);
select is_empty(
  $$select 1 from public.media_assets where property_id = 'b0000000-0000-0000-0000-000000000010'$$,
  'media_assets: A cannot see B rows'
);
select isnt_empty(
  $$select 1 from public.media_assets where property_id = 'a0000000-0000-0000-0000-000000000010'$$,
  'media_assets: A sees own rows'
);
select is_empty(
  $$select 1 from public.translations where property_id = 'b0000000-0000-0000-0000-000000000010'$$,
  'translations: A cannot see B rows'
);
select isnt_empty(
  $$select 1 from public.translations where property_id = 'a0000000-0000-0000-0000-000000000010'$$,
  'translations: A sees own rows'
);
select is_empty(
  $$select 1 from public.stays where property_id = 'b0000000-0000-0000-0000-000000000010'$$,
  'stays: A cannot see B rows'
);
select isnt_empty(
  $$select 1 from public.stays where property_id = 'a0000000-0000-0000-0000-000000000010'$$,
  'stays: A sees own rows'
);
select is_empty(
  $$select 1 from public.ical_feeds where property_id = 'b0000000-0000-0000-0000-000000000010'$$,
  'ical_feeds: A cannot see B rows'
);
select isnt_empty(
  $$select 1 from public.ical_feeds where property_id = 'a0000000-0000-0000-0000-000000000010'$$,
  'ical_feeds: A sees own rows'
);
select is_empty(
  $$select 1 from public.guest_sessions where property_id = 'b0000000-0000-0000-0000-000000000010'$$,
  'guest_sessions: A cannot see B rows'
);
select isnt_empty(
  $$select 1 from public.guest_sessions where property_id = 'a0000000-0000-0000-0000-000000000010'$$,
  'guest_sessions: A sees own rows'
);
select is_empty(
  $$select 1 from public.conversations where property_id = 'b0000000-0000-0000-0000-000000000010'$$,
  'conversations: A cannot see B rows'
);
select isnt_empty(
  $$select 1 from public.conversations where property_id = 'a0000000-0000-0000-0000-000000000010'$$,
  'conversations: A sees own rows'
);
select is_empty(
  $$select 1 from public.messages where property_id = 'b0000000-0000-0000-0000-000000000010'$$,
  'messages: A cannot see B rows'
);
select isnt_empty(
  $$select 1 from public.messages where property_id = 'a0000000-0000-0000-0000-000000000010'$$,
  'messages: A sees own rows'
);
select is_empty(
  $$select 1 from public.feedback where property_id = 'b0000000-0000-0000-0000-000000000010'$$,
  'feedback: A cannot see B rows'
);
select isnt_empty(
  $$select 1 from public.feedback where property_id = 'a0000000-0000-0000-0000-000000000010'$$,
  'feedback: A sees own rows'
);
select is_empty(
  $$select 1 from public.unanswered_questions where property_id = 'b0000000-0000-0000-0000-000000000010'$$,
  'unanswered_questions: A cannot see B rows'
);
select isnt_empty(
  $$select 1 from public.unanswered_questions where property_id = 'a0000000-0000-0000-0000-000000000010'$$,
  'unanswered_questions: A sees own rows'
);
select is_empty(
  $$select 1 from public.ai_usage where property_id = 'b0000000-0000-0000-0000-000000000010'$$,
  'ai_usage: A cannot see B rows'
);
select isnt_empty(
  $$select 1 from public.ai_usage where property_id = 'a0000000-0000-0000-0000-000000000010'$$,
  'ai_usage: A sees own rows'
);

-- ---------------------------------------------------------------------------
-- INSERT with B's property_id fails (42501) on every insertable table.
-- ---------------------------------------------------------------------------

select throws_ok(
  $$insert into public.properties (owner_id, slug, name, timezone)
    values ('b0000000-0000-0000-0000-000000000001', 'x-pgtap', 'x', 'UTC')$$,
  '42501',
  null,
  'properties: A cannot insert a property owned by B'
);
select throws_ok(
  $$insert into public.sections (property_id, name, kind)
    values ('b0000000-0000-0000-0000-000000000010', 'x', 'inside')$$,
  '42501',
  null,
  'sections: A cannot insert into B property'
);
select throws_ok(
  $$insert into public.knowledge_items (property_id, section_id, type, title)
    values ('b0000000-0000-0000-0000-000000000010', 'b0000000-0000-0000-0000-000000000011', 'faq', 'x')$$,
  '42501',
  null,
  'knowledge_items: A cannot insert into B property'
);
select throws_ok(
  $$insert into public.media_assets (property_id, section_id, kind, storage_path)
    values ('b0000000-0000-0000-0000-000000000010', 'b0000000-0000-0000-0000-000000000011', 'image', 'x.jpg')$$,
  '42501',
  null,
  'media_assets: A cannot insert into B property'
);
select throws_ok(
  $$insert into public.translations (property_id, entity_type, entity_id, locale, source_hash, content)
    values ('b0000000-0000-0000-0000-000000000010', 'knowledge_items', 'b0000000-0000-0000-0000-000000000012', 'es', 'x', '{}')$$,
  '42501',
  null,
  'translations: A cannot insert into B property'
);
select throws_ok(
  $$insert into public.stays (property_id, code_hash, check_in, check_out)
    values ('b0000000-0000-0000-0000-000000000010', 'x', now(), now() + interval '1 day')$$,
  '42501',
  null,
  'stays: A cannot insert into B property'
);
select throws_ok(
  $$insert into public.ical_feeds (property_id, url_secret_id, provider)
    values ('b0000000-0000-0000-0000-000000000010', 'a0000000-0000-0000-0000-00000000ff17', 'airbnb')$$,
  '42501',
  null,
  'ical_feeds: A cannot insert into B property'
);
select throws_ok(
  $$insert into public.messages (property_id, conversation_id, role, content)
    values ('b0000000-0000-0000-0000-000000000010', 'a0000000-0000-0000-0000-000000000019', 'host', 'x')$$,
  '42501',
  null,
  'messages: A cannot insert into B property'
);

-- ---------------------------------------------------------------------------
-- UPDATE on B's rows affects 0 rows (USING hides them entirely).
-- ---------------------------------------------------------------------------

select results_eq(
  $$with u as (update public.admins set name = 'x' where id = 'b0000000-0000-0000-0000-000000000001' returning 1)
    select count(*)::int from u$$,
  $$values (0)$$,
  'admins: update of B row affects 0 rows'
);
select results_eq(
  $$with u as (update public.properties set name = 'x' where id = 'b0000000-0000-0000-0000-000000000010' returning 1)
    select count(*)::int from u$$,
  $$values (0)$$,
  'properties: update of B row affects 0 rows'
);
select results_eq(
  $$with u as (update public.sections set name = 'x' where property_id = 'b0000000-0000-0000-0000-000000000010' returning 1)
    select count(*)::int from u$$,
  $$values (0)$$,
  'sections: update of B rows affects 0 rows'
);
select results_eq(
  $$with u as (update public.knowledge_items set title = 'x' where property_id = 'b0000000-0000-0000-0000-000000000010' returning 1)
    select count(*)::int from u$$,
  $$values (0)$$,
  'knowledge_items: update of B rows affects 0 rows'
);
select results_eq(
  $$with u as (update public.media_assets set caption = 'x' where property_id = 'b0000000-0000-0000-0000-000000000010' returning 1)
    select count(*)::int from u$$,
  $$values (0)$$,
  'media_assets: update of B rows affects 0 rows'
);
select results_eq(
  $$with u as (update public.translations set is_override = true where property_id = 'b0000000-0000-0000-0000-000000000010' returning 1)
    select count(*)::int from u$$,
  $$values (0)$$,
  'translations: update of B rows affects 0 rows'
);
select throws_ok(
  $$update public.stays set guest_name = 'x' where property_id = 'b0000000-0000-0000-0000-000000000010'$$,
  '42501',
  null,
  'stays: direct update denied; all writes go through the stay RPCs'
);
select results_eq(
  $$with u as (update public.ical_feeds set last_error = 'x' where property_id = 'b0000000-0000-0000-0000-000000000010' returning 1)
    select count(*)::int from u$$,
  $$values (0)$$,
  'ical_feeds: update of B rows affects 0 rows'
);
select results_eq(
  $$with u as (update public.guest_sessions set revoked_at = now() where property_id = 'b0000000-0000-0000-0000-000000000010' returning 1)
    select count(*)::int from u$$,
  $$values (0)$$,
  'guest_sessions: update of B rows affects 0 rows'
);
select results_eq(
  $$with u as (update public.conversations set status = 'closed' where property_id = 'b0000000-0000-0000-0000-000000000010' returning 1)
    select count(*)::int from u$$,
  $$values (0)$$,
  'conversations: update of B rows affects 0 rows'
);
select results_eq(
  $$with u as (update public.unanswered_questions set resolved_item_id = 'a0000000-0000-0000-0000-000000000012' where property_id = 'b0000000-0000-0000-0000-000000000010' returning 1)
    select count(*)::int from u$$,
  $$values (0)$$,
  'unanswered_questions: update of B rows affects 0 rows'
);

-- ---------------------------------------------------------------------------
-- A cannot move an own row to B's property nor transfer a property to B.
-- ---------------------------------------------------------------------------

select throws_ok(
  $$update public.sections set property_id = 'b0000000-0000-0000-0000-000000000010'
    where id = 'a0000000-0000-0000-0000-000000000011'$$,
  '42501',
  null,
  'sections: A cannot move an own row to B property'
);
select throws_ok(
  $$update public.stays set property_id = 'b0000000-0000-0000-0000-000000000010'
    where id = 'a0000000-0000-0000-0000-000000000016'$$,
  '42501',
  null,
  'stays: A cannot move an own row to B property'
);
select throws_ok(
  $$update public.properties set owner_id = 'b0000000-0000-0000-0000-000000000001'
    where id = 'a0000000-0000-0000-0000-000000000010'$$,
  '42501',
  null,
  'properties: A cannot transfer a property to B'
);

-- ---------------------------------------------------------------------------
-- DELETE is revoked for authenticated on every table.
-- ---------------------------------------------------------------------------

select throws_ok($$delete from public.admins$$, '42501', null, 'DELETE denied: admins');
select throws_ok($$delete from public.properties$$, '42501', null, 'DELETE denied: properties');
select throws_ok($$delete from public.sections$$, '42501', null, 'DELETE denied: sections');
select throws_ok($$delete from public.knowledge_items$$, '42501', null, 'DELETE denied: knowledge_items');
select throws_ok($$delete from public.knowledge_chunks$$, '42501', null, 'DELETE denied: knowledge_chunks');
select throws_ok($$delete from public.media_assets$$, '42501', null, 'DELETE denied: media_assets');
select throws_ok($$delete from public.translations$$, '42501', null, 'DELETE denied: translations');
select throws_ok($$delete from public.stays$$, '42501', null, 'DELETE denied: stays');
select throws_ok($$delete from public.ical_feeds$$, '42501', null, 'DELETE denied: ical_feeds');
select throws_ok($$delete from public.guest_sessions$$, '42501', null, 'DELETE denied: guest_sessions');
select throws_ok($$delete from public.conversations$$, '42501', null, 'DELETE denied: conversations');
select throws_ok($$delete from public.messages$$, '42501', null, 'DELETE denied: messages');
select throws_ok($$delete from public.feedback$$, '42501', null, 'DELETE denied: feedback');
select throws_ok($$delete from public.unanswered_questions$$, '42501', null, 'DELETE denied: unanswered_questions');
select throws_ok($$delete from public.notifications$$, '42501', null, 'DELETE denied: notifications');
select throws_ok($$delete from public.ai_usage$$, '42501', null, 'DELETE denied: ai_usage');

-- ---------------------------------------------------------------------------
-- Read-only / insert-restricted tables reject writes even on A's own property.
-- ---------------------------------------------------------------------------

select throws_ok(
  $$insert into public.admins default values$$,
  '42501',
  null,
  'admins: INSERT denied (rows are created by the #7 trigger)'
);
select throws_ok(
  $$insert into public.knowledge_chunks default values$$,
  '42501',
  null,
  'knowledge_chunks: INSERT denied'
);
select throws_ok(
  $$insert into public.ai_usage default values$$,
  '42501',
  null,
  'ai_usage: INSERT denied'
);
select throws_ok(
  $$insert into public.feedback default values$$,
  '42501',
  null,
  'feedback: INSERT denied'
);
select throws_ok(
  $$insert into public.notifications default values$$,
  '42501',
  null,
  'notifications: INSERT denied'
);
select throws_ok(
  $$insert into public.guest_sessions default values$$,
  '42501',
  null,
  'guest_sessions: INSERT denied'
);
select throws_ok(
  $$insert into public.conversations default values$$,
  '42501',
  null,
  'conversations: INSERT denied'
);
select throws_ok(
  $$insert into public.unanswered_questions default values$$,
  '42501',
  null,
  'unanswered_questions: INSERT denied'
);
select throws_ok(
  $$update public.messages set content = 'x'$$,
  '42501',
  null,
  'messages: UPDATE denied'
);
select throws_ok(
  $$update public.knowledge_chunks set content = 'x'$$,
  '42501',
  null,
  'knowledge_chunks: UPDATE denied'
);
select throws_ok(
  $$update public.ai_usage set tokens_in = 1$$,
  '42501',
  null,
  'ai_usage: UPDATE denied'
);
select throws_ok(
  $$update public.feedback set rating = 3$$,
  '42501',
  null,
  'feedback: UPDATE denied'
);
select throws_ok(
  $$update public.notifications set status = 'sent'$$,
  '42501',
  null,
  'notifications: UPDATE denied'
);

-- ---------------------------------------------------------------------------
-- Limited tables: only the listed columns/rows may change.
-- ---------------------------------------------------------------------------

select lives_ok(
  $$update public.guest_sessions set revoked_at = now()
    where id = 'a0000000-0000-0000-0000-000000000018'$$,
  'guest_sessions: A can set revoked_at on own session'
);
select throws_ok(
  $$update public.guest_sessions set expires_at = now()
    where id = 'a0000000-0000-0000-0000-000000000018'$$,
  '42501',
  null,
  'guest_sessions: A cannot update non-listed column expires_at'
);
select lives_ok(
  $$update public.conversations set status = 'closed'
    where id = 'a0000000-0000-0000-0000-000000000019'$$,
  'conversations: A can set status on own conversation'
);
select throws_ok(
  $$update public.conversations set kind = 'host'
    where id = 'a0000000-0000-0000-0000-000000000019'$$,
  '42501',
  null,
  'conversations: A cannot update non-listed column kind'
);
select lives_ok(
  $$update public.unanswered_questions set resolved_item_id = 'a0000000-0000-0000-0000-000000000012'
    where id = 'a0000000-0000-0000-0000-000000000022'$$,
  'unanswered_questions: A can set resolved_item_id on own row'
);
select throws_ok(
  $$update public.unanswered_questions set question = 'x'
    where id = 'a0000000-0000-0000-0000-000000000022'$$,
  '42501',
  null,
  'unanswered_questions: A cannot update non-listed column question'
);
select lives_ok(
  $$update public.admins set name = 'Admin A2'
    where id = 'a0000000-0000-0000-0000-000000000001'$$,
  'admins: A can update listed profile columns'
);
select throws_ok(
  $$update public.admins set deleted_at = now()
    where id = 'a0000000-0000-0000-0000-000000000001'$$,
  '42501',
  null,
  'admins: A cannot update non-listed column deleted_at'
);
select lives_ok(
  $$insert into public.messages (property_id, conversation_id, role, content)
    values ('a0000000-0000-0000-0000-000000000010', 'a0000000-0000-0000-0000-000000000019', 'host', 'reply')$$,
  'messages: A can insert a host message on own property'
);
select throws_ok(
  $$insert into public.messages (property_id, conversation_id, role, content)
    values ('a0000000-0000-0000-0000-000000000010', 'a0000000-0000-0000-0000-000000000019', 'guest', 'hi')$$,
  '42501',
  null,
  'messages: A cannot insert a guest message'
);

-- ---------------------------------------------------------------------------
-- Composite FKs reject cross-property references (DB level, as postgres).
-- ---------------------------------------------------------------------------

reset role;

select throws_ok(
  $$insert into public.knowledge_items (property_id, section_id, type, title)
    values ('a0000000-0000-0000-0000-000000000010', 'b0000000-0000-0000-0000-000000000011', 'faq', 'x')$$,
  '23503',
  null,
  'knowledge_items cannot reference a section from another property'
);
select throws_ok(
  $$insert into public.media_assets (property_id, section_id, kind, storage_path)
    values ('a0000000-0000-0000-0000-000000000010', 'b0000000-0000-0000-0000-000000000011', 'image', 'x.jpg')$$,
  '23503',
  null,
  'media_assets cannot reference a section from another property'
);
select throws_ok(
  $$insert into public.feedback (property_id, stay_id, section_id, rating)
    values ('a0000000-0000-0000-0000-000000000010', 'a0000000-0000-0000-0000-000000000016', 'b0000000-0000-0000-0000-000000000011', 4)$$,
  '23503',
  null,
  'feedback cannot reference a section from another property'
);
select throws_ok(
  $$insert into public.unanswered_questions (property_id, stay_id, question, locale, resolved_item_id)
    values ('a0000000-0000-0000-0000-000000000010', 'a0000000-0000-0000-0000-000000000016', 'x', 'en', 'b0000000-0000-0000-0000-000000000012')$$,
  '23503',
  null,
  'unanswered_questions cannot resolve to an item from another property'
);
select throws_ok(
  $$update public.properties set cover_media_id = 'b0000000-0000-0000-0000-000000000013'
    where id = 'a0000000-0000-0000-0000-000000000010'$$,
  '23503',
  null,
  'properties cannot use a cover media from another property'
);

-- ---------------------------------------------------------------------------
-- The anon role has no privileges anywhere: every verb on every table fails.
-- ---------------------------------------------------------------------------

select tests.as_anon ();

-- anon assertions generated below (4 verbs x 16 tables)
select throws_ok($$select * from public.admins$$, '42501', null, 'anon SELECT denied: admins');
select throws_ok($$insert into public.admins default values$$, '42501', null, 'anon INSERT denied: admins');
select throws_ok($$update public.admins set id = id$$, '42501', null, 'anon UPDATE denied: admins');
select throws_ok($$delete from public.admins$$, '42501', null, 'anon DELETE denied: admins');
select throws_ok($$select * from public.properties$$, '42501', null, 'anon SELECT denied: properties');
select throws_ok($$insert into public.properties default values$$, '42501', null, 'anon INSERT denied: properties');
select throws_ok($$update public.properties set id = id$$, '42501', null, 'anon UPDATE denied: properties');
select throws_ok($$delete from public.properties$$, '42501', null, 'anon DELETE denied: properties');
select throws_ok($$select * from public.sections$$, '42501', null, 'anon SELECT denied: sections');
select throws_ok($$insert into public.sections default values$$, '42501', null, 'anon INSERT denied: sections');
select throws_ok($$update public.sections set id = id$$, '42501', null, 'anon UPDATE denied: sections');
select throws_ok($$delete from public.sections$$, '42501', null, 'anon DELETE denied: sections');
select throws_ok($$select * from public.knowledge_items$$, '42501', null, 'anon SELECT denied: knowledge_items');
select throws_ok($$insert into public.knowledge_items default values$$, '42501', null, 'anon INSERT denied: knowledge_items');
select throws_ok($$update public.knowledge_items set id = id$$, '42501', null, 'anon UPDATE denied: knowledge_items');
select throws_ok($$delete from public.knowledge_items$$, '42501', null, 'anon DELETE denied: knowledge_items');
select throws_ok($$select * from public.knowledge_chunks$$, '42501', null, 'anon SELECT denied: knowledge_chunks');
select throws_ok($$insert into public.knowledge_chunks default values$$, '42501', null, 'anon INSERT denied: knowledge_chunks');
select throws_ok($$update public.knowledge_chunks set id = id$$, '42501', null, 'anon UPDATE denied: knowledge_chunks');
select throws_ok($$delete from public.knowledge_chunks$$, '42501', null, 'anon DELETE denied: knowledge_chunks');
select throws_ok($$select * from public.media_assets$$, '42501', null, 'anon SELECT denied: media_assets');
select throws_ok($$insert into public.media_assets default values$$, '42501', null, 'anon INSERT denied: media_assets');
select throws_ok($$update public.media_assets set id = id$$, '42501', null, 'anon UPDATE denied: media_assets');
select throws_ok($$delete from public.media_assets$$, '42501', null, 'anon DELETE denied: media_assets');
select throws_ok($$select * from public.translations$$, '42501', null, 'anon SELECT denied: translations');
select throws_ok($$insert into public.translations default values$$, '42501', null, 'anon INSERT denied: translations');
select throws_ok($$update public.translations set id = id$$, '42501', null, 'anon UPDATE denied: translations');
select throws_ok($$delete from public.translations$$, '42501', null, 'anon DELETE denied: translations');
select throws_ok($$select * from public.stays$$, '42501', null, 'anon SELECT denied: stays');
select throws_ok($$insert into public.stays default values$$, '42501', null, 'anon INSERT denied: stays');
select throws_ok($$update public.stays set id = id$$, '42501', null, 'anon UPDATE denied: stays');
select throws_ok($$delete from public.stays$$, '42501', null, 'anon DELETE denied: stays');
select throws_ok($$select * from public.ical_feeds$$, '42501', null, 'anon SELECT denied: ical_feeds');
select throws_ok($$insert into public.ical_feeds default values$$, '42501', null, 'anon INSERT denied: ical_feeds');
select throws_ok($$update public.ical_feeds set id = id$$, '42501', null, 'anon UPDATE denied: ical_feeds');
select throws_ok($$delete from public.ical_feeds$$, '42501', null, 'anon DELETE denied: ical_feeds');
select throws_ok($$select * from public.guest_sessions$$, '42501', null, 'anon SELECT denied: guest_sessions');
select throws_ok($$insert into public.guest_sessions default values$$, '42501', null, 'anon INSERT denied: guest_sessions');
select throws_ok($$update public.guest_sessions set id = id$$, '42501', null, 'anon UPDATE denied: guest_sessions');
select throws_ok($$delete from public.guest_sessions$$, '42501', null, 'anon DELETE denied: guest_sessions');
select throws_ok($$select * from public.conversations$$, '42501', null, 'anon SELECT denied: conversations');
select throws_ok($$insert into public.conversations default values$$, '42501', null, 'anon INSERT denied: conversations');
select throws_ok($$update public.conversations set id = id$$, '42501', null, 'anon UPDATE denied: conversations');
select throws_ok($$delete from public.conversations$$, '42501', null, 'anon DELETE denied: conversations');
select throws_ok($$select * from public.messages$$, '42501', null, 'anon SELECT denied: messages');
select throws_ok($$insert into public.messages default values$$, '42501', null, 'anon INSERT denied: messages');
select throws_ok($$update public.messages set id = id$$, '42501', null, 'anon UPDATE denied: messages');
select throws_ok($$delete from public.messages$$, '42501', null, 'anon DELETE denied: messages');
select throws_ok($$select * from public.feedback$$, '42501', null, 'anon SELECT denied: feedback');
select throws_ok($$insert into public.feedback default values$$, '42501', null, 'anon INSERT denied: feedback');
select throws_ok($$update public.feedback set id = id$$, '42501', null, 'anon UPDATE denied: feedback');
select throws_ok($$delete from public.feedback$$, '42501', null, 'anon DELETE denied: feedback');
select throws_ok($$select * from public.unanswered_questions$$, '42501', null, 'anon SELECT denied: unanswered_questions');
select throws_ok($$insert into public.unanswered_questions default values$$, '42501', null, 'anon INSERT denied: unanswered_questions');
select throws_ok($$update public.unanswered_questions set id = id$$, '42501', null, 'anon UPDATE denied: unanswered_questions');
select throws_ok($$delete from public.unanswered_questions$$, '42501', null, 'anon DELETE denied: unanswered_questions');
select throws_ok($$select * from public.notifications$$, '42501', null, 'anon SELECT denied: notifications');
select throws_ok($$insert into public.notifications default values$$, '42501', null, 'anon INSERT denied: notifications');
select throws_ok($$update public.notifications set id = id$$, '42501', null, 'anon UPDATE denied: notifications');
select throws_ok($$delete from public.notifications$$, '42501', null, 'anon DELETE denied: notifications');
select throws_ok($$select * from public.ai_usage$$, '42501', null, 'anon SELECT denied: ai_usage');
select throws_ok($$insert into public.ai_usage default values$$, '42501', null, 'anon INSERT denied: ai_usage');
select throws_ok($$update public.ai_usage set id = id$$, '42501', null, 'anon UPDATE denied: ai_usage');
select throws_ok($$delete from public.ai_usage$$, '42501', null, 'anon DELETE denied: ai_usage');
select * from finish ();

rollback;
