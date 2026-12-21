-- Ask-me-anything retrieval (issue #20): match_knowledge_chunks is
-- service_role-only, property-scoped, visibility-aware and hybrid
-- (full-text OR of lexemes fused with cosine distance via RRF).
begin;

create extension if not exists pgtap with schema extensions;

select plan(11);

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
-- Fixtures: owner, property A (public item, stay_only item, soft-deleted
-- item, published media) and property B for tenant isolation. Chunks are
-- inserted directly — the replace RPC is covered by its own test.
-- ---------------------------------------------------------------------------

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, confirmation_token, recovery_token,
  email_change_token_new, email_change, raw_app_meta_data,
  raw_user_meta_data, created_at, updated_at
)
values (
  'e0000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'admin-e@test.local',
  extensions.crypt('password', extensions.gen_salt('bf')),
  now(), '', '', '', '', '{}', '{}', now(), now()
);

insert into public.admins (id, name)
values ('e0000000-0000-0000-0000-000000000001', 'Admin E')
on conflict (id) do update set name = excluded.name;

insert into public.properties (id, owner_id, slug, name, timezone)
values
  (
    'e0000000-0000-0000-0000-000000000010',
    'e0000000-0000-0000-0000-000000000001',
    'casa-e-pgtap', 'Casa E', 'UTC'
  ),
  (
    'e0000000-0000-0000-0000-000000000020',
    'e0000000-0000-0000-0000-000000000001',
    'casa-e2-pgtap', 'Casa E2', 'UTC'
  );

insert into public.sections (id, property_id, name, kind)
values (
  'e0000000-0000-0000-0000-000000000011',
  'e0000000-0000-0000-0000-000000000010',
  'Kitchen', 'inside'
);

insert into public.knowledge_items (id, property_id, section_id, type, title, visibility)
values
  (
    'e0000000-0000-0000-0000-000000000012',
    'e0000000-0000-0000-0000-000000000010',
    'e0000000-0000-0000-0000-000000000011',
    'item_location', 'Screwdriver', 'public'
  ),
  (
    'e0000000-0000-0000-0000-000000000013',
    'e0000000-0000-0000-0000-000000000010',
    'e0000000-0000-0000-0000-000000000011',
    'faq', 'Secret wifi tip', 'stay_only'
  ),
  (
    'e0000000-0000-0000-0000-000000000014',
    'e0000000-0000-0000-0000-000000000010',
    'e0000000-0000-0000-0000-000000000011',
    'faq', 'Router', 'public'
  ),
  (
    'e0000000-0000-0000-0000-000000000022',
    'e0000000-0000-0000-0000-000000000020',
    null,
    'faq', 'Other property screwdriver', 'public'
  );

insert into public.knowledge_chunks (
  property_id, source_type, source_id, chunk_index, content,
  content_hash, embedding, visibility
)
values
  -- item-1: matches the question by full-text and by vector
  (
    'e0000000-0000-0000-0000-000000000010', 'item',
    'e0000000-0000-0000-0000-000000000012', 0,
    'Kitchen › Screwdriver' || E'\n\n' || 'Item: screwdriver Location: kitchen drawer',
    'hash-a',
    array_fill(0.5::float8, array[1536])::extensions.vector,
    'public'
  ),
  -- item-2: stay_only, matches full-text only
  (
    'e0000000-0000-0000-0000-000000000010', 'item',
    'e0000000-0000-0000-0000-000000000013', 0,
    'Kitchen › Secret wifi tip' || E'\n\n' || 'The screwdriver hides behind the router',
    'hash-b',
    null,
    'stay_only'
  ),
  -- item-3: exact router model name, full-text only
  (
    'e0000000-0000-0000-0000-000000000010', 'item',
    'e0000000-0000-0000-0000-000000000014', 0,
    'Kitchen › Router' || E'\n\n' || 'Appliance: Router Model: AX3000-Pro',
    'hash-c',
    null,
    'public'
  ),
  -- property B: also mentions screwdriver; must never leak into A's results
  (
    'e0000000-0000-0000-0000-000000000020', 'item',
    'e0000000-0000-0000-0000-000000000022', 0,
    'Other property screwdriver' || E'\n\n' || 'The screwdriver is in the shed',
    'hash-d',
    array_fill(0.5::float8, array[1536])::extensions.vector,
    'public'
  ),
  -- soft-deleted chunk on item-1: excluded everywhere
  (
    'e0000000-0000-0000-0000-000000000010', 'item',
    'e0000000-0000-0000-0000-000000000012', 99,
    'Kitchen › Screwdriver' || E'\n\n' || 'screwdriver deleted fragment',
    'hash-e',
    null,
    'public'
  );

update public.knowledge_chunks
  set deleted_at = now()
  where content_hash = 'hash-e';

-- ---------------------------------------------------------------------------
-- Privileges: only service_role can run retrieval.
-- ---------------------------------------------------------------------------

select tests.as_anon ();

select throws_ok(
  $$select * from public.match_knowledge_chunks(
    'e0000000-0000-0000-0000-000000000010', 'screwdriver')$$,
  '42501', null, 'anon cannot call match_knowledge_chunks'
);

select tests.authenticate_as ('e0000000-0000-0000-0000-000000000001');

select throws_ok(
  $$select * from public.match_knowledge_chunks(
    'e0000000-0000-0000-0000-000000000010', 'screwdriver')$$,
  '42501', null, 'authenticated cannot call match_knowledge_chunks'
);

-- ---------------------------------------------------------------------------
-- Retrieval behaviour (service_role).
-- ---------------------------------------------------------------------------

select tests.as_service_role ();

select is(
  (
    select count(*)::integer
      from public.match_knowledge_chunks(
        'e0000000-0000-0000-0000-000000000010', 'screwdriver', null, false)
  ),
  1,
  'only the public screwdriver chunk of property A is returned'
);

select is(
  (
    select count(*)::integer
      from public.match_knowledge_chunks(
        'e0000000-0000-0000-0000-000000000010', 'screwdriver', null, true)
  ),
  2,
  'stay_only chunk joins once p_include_stay_only is true'
);

select is(
  (
    select count(*)::integer
      from public.match_knowledge_chunks(
        'e0000000-0000-0000-0000-000000000010',
        'screwdriver', null, true, 1)
  ),
  1,
  'p_limit caps the result set'
);

select is(
  (
    select source_id::text
      from public.match_knowledge_chunks(
        'e0000000-0000-0000-0000-000000000010',
        'What model is AX3000-Pro?', null, false)
  ),
  'e0000000-0000-0000-0000-000000000014',
  'exact model name found by full-text without embeddings'
);

select is(
  (
    select count(*)::integer
      from public.match_knowledge_chunks(
        'e0000000-0000-0000-0000-000000000010',
        'Where is the screwdriver?', null, true)
  ) >= 2,
  true,
  'a natural-language question matches by OR of lexemes'
);

-- Hybrid: the chunk matching both lists beats a full-text-only hit even
-- when its fts rank is lower.

insert into public.knowledge_chunks (
  property_id, source_type, source_id, chunk_index, content,
  content_hash, embedding, visibility
)
values (
  'e0000000-0000-0000-0000-000000000010', 'item',
  'e0000000-0000-0000-0000-000000000012', 1,
  'Kitchen › Screwdriver' || E'\n\n' ||
    'screwdriver screwdriver screwdriver screwdriver screwdriver',
  'hash-f',
  null,
  'public'
);

select is(
  (
    select chunk_index
      from public.match_knowledge_chunks(
        'e0000000-0000-0000-0000-000000000010',
        'screwdriver',
        array_fill(0.5::float8, array[1536])::extensions.vector,
        true)
     order by score desc
     limit 1
  ),
  0,
  'RRF ranks the chunk found by both lists above single-list hits'
);

-- A query embedding must not resurrect other properties' chunks even when
-- they carry the identical vector.
select is(
  (
    select count(*)::integer
      from public.match_knowledge_chunks(
        'e0000000-0000-0000-0000-000000000010',
        'zzznomatch',
        array_fill(0.5::float8, array[1536])::extensions.vector,
        true)
  ),
  1,
  'vector list stays inside the session property'
);

-- An empty query (no lexemes) still returns vector neighbours.
select is(
  (
    select count(*)::integer
      from public.match_knowledge_chunks(
        'e0000000-0000-0000-0000-000000000010',
        '123',
        array_fill(0.4::float8, array[1536])::extensions.vector,
        false)
  ) >= 1,
  true,
  'vector-only retrieval works when full-text has no hits'
);

-- p_limit is clamped to 20 regardless of what the caller asks for.

insert into public.knowledge_chunks (
  property_id, source_type, source_id, chunk_index, content,
  content_hash, embedding, visibility
)
select
  'e0000000-0000-0000-0000-000000000010', 'item',
  'e0000000-0000-0000-0000-000000000012', 100 + g,
  'bulk screwdriver chunk ' || g, 'bulk-' || g, null, 'public'
from generate_series(1, 25) as g;

select is(
  (
    select count(*)::integer
      from public.match_knowledge_chunks(
        'e0000000-0000-0000-0000-000000000010',
        'screwdriver', null, true, 100)
  ),
  20,
  'p_limit is clamped to 20'
);

select * from finish();
rollback;
