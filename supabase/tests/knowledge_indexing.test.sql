-- Knowledge indexing pipeline (issue #19): service_role-only RPCs, the
-- replace/delete chunk swap, source-scoped visibility, the sync triggers
-- and the reconciler's list_index_drift.
begin;

create extension if not exists pgtap with schema extensions;

select plan(29);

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
-- Fixtures: owner, live property with a section, a stay_only item, an
-- unpublished media and a published media; a second property for the
-- property-delete trigger.
-- ---------------------------------------------------------------------------

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, confirmation_token, recovery_token,
  email_change_token_new, email_change, raw_app_meta_data,
  raw_user_meta_data, created_at, updated_at
)
values (
  'd0000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'admin-d@test.local',
  extensions.crypt('password', extensions.gen_salt('bf')),
  now(), '', '', '', '', '{}', '{}', now(), now()
);

insert into public.admins (id, name)
values ('d0000000-0000-0000-0000-000000000001', 'Admin D')
on conflict (id) do update set name = excluded.name;

insert into public.properties (id, owner_id, slug, name, timezone)
values
  (
    'd0000000-0000-0000-0000-000000000010',
    'd0000000-0000-0000-0000-000000000001',
    'casa-d-pgtap', 'Casa D', 'UTC'
  ),
  (
    'd0000000-0000-0000-0000-000000000020',
    'd0000000-0000-0000-0000-000000000001',
    'casa-d2-pgtap', 'Casa D2', 'UTC'
  );

insert into public.sections (id, property_id, name, kind)
values (
  'd0000000-0000-0000-0000-000000000011',
  'd0000000-0000-0000-0000-000000000010',
  'Kitchen', 'inside'
);

insert into public.knowledge_items (
  id, property_id, section_id, type, title, visibility
)
values (
  'd0000000-0000-0000-0000-000000000012',
  'd0000000-0000-0000-0000-000000000010',
  'd0000000-0000-0000-0000-000000000011',
  'faq', 'Wifi', 'stay_only'
);

insert into public.knowledge_items (
  id, property_id, type, title, visibility
)
values (
  'd0000000-0000-0000-0000-000000000022',
  'd0000000-0000-0000-0000-000000000020',
  'faq', 'Other', 'public'
);

insert into public.media_assets (
  id, property_id, section_id, kind, storage_path, mux_upload_id, status,
  caption, alt
)
values
  (
    'd0000000-0000-0000-0000-0000000000aa',
    'd0000000-0000-0000-0000-000000000010',
    'd0000000-0000-0000-0000-000000000011',
    'image', 'd/x.jpg', null, 'published', 'Pool', 'The pool'
  ),
  (
    'd0000000-0000-0000-0000-0000000000ab',
    'd0000000-0000-0000-0000-000000000010',
    'd0000000-0000-0000-0000-000000000011',
    'image', 'd/y.jpg', null, 'needs_review', null, null
  ),
  (
    'd0000000-0000-0000-0000-0000000000ac',
    'd0000000-0000-0000-0000-000000000010',
    'd0000000-0000-0000-0000-000000000011',
    'video', null, 'mux-upload-d', 'published', 'Tour', 'Video tour'
  );

-- ---------------------------------------------------------------------------
-- Privileges: anon and authenticated cannot execute the RPCs.
-- ---------------------------------------------------------------------------

select tests.as_anon ();

select throws_ok(
  $$select public.replace_knowledge_chunks('item',
    'd0000000-0000-0000-0000-000000000012', '[]'::jsonb)$$,
  '42501', null, 'anon cannot call replace_knowledge_chunks'
);
select throws_ok(
  $$select public.delete_knowledge_chunks('item',
    'd0000000-0000-0000-0000-000000000012')$$,
  '42501', null, 'anon cannot call delete_knowledge_chunks'
);
select throws_ok(
  $$select * from public.list_index_drift(10, false)$$,
  '42501', null, 'anon cannot call list_index_drift'
);

select tests.authenticate_as ('d0000000-0000-0000-0000-000000000001');

select throws_ok(
  $$select public.replace_knowledge_chunks('item',
    'd0000000-0000-0000-0000-000000000012', '[]'::jsonb)$$,
  '42501', null, 'authenticated cannot call replace_knowledge_chunks'
);
select throws_ok(
  $$select public.delete_knowledge_chunks('item',
    'd0000000-0000-0000-0000-000000000012')$$,
  '42501', null, 'authenticated cannot call delete_knowledge_chunks'
);
select throws_ok(
  $$select * from public.list_index_drift(10, false)$$,
  '42501', null, 'authenticated cannot call list_index_drift'
);

-- ---------------------------------------------------------------------------
-- replace_knowledge_chunks: inserts take property_id and visibility from the
-- source row, then a second call swaps the whole set.
-- ---------------------------------------------------------------------------

select tests.as_service_role ();

select is(
  public.replace_knowledge_chunks(
    'item', 'd0000000-0000-0000-0000-000000000012',
    jsonb_build_array(
      jsonb_build_object(
        'chunk_index', 0, 'content', 'Wifi first', 'content_hash', 'h1',
        'embedding', to_jsonb(array_fill(0.1::float8, array[1536]))),
      jsonb_build_object(
        'chunk_index', 1, 'content', 'Wifi second', 'content_hash', 'h2',
        'embedding', null::jsonb)
    )),
  2,
  'replace returns the inserted count'
);

select is(
  (select count(*)::int from public.knowledge_chunks
    where source_type = 'item'
      and source_id = 'd0000000-0000-0000-0000-000000000012'),
  2,
  'two chunks are stored'
);

select is(
  (select property_id from public.knowledge_chunks
    where source_id = 'd0000000-0000-0000-0000-000000000012' limit 1),
  'd0000000-0000-0000-0000-000000000010'::uuid,
  'property_id comes from the source row'
);

select is(
  (select visibility::text from public.knowledge_chunks
    where source_id = 'd0000000-0000-0000-0000-000000000012' limit 1),
  'stay_only',
  'visibility comes from the item'
);

select is(
  (select embedding is not null from public.knowledge_chunks
    where source_id = 'd0000000-0000-0000-0000-000000000012'
      and chunk_index = 0),
  true,
  'a supplied embedding is stored'
);

select is(
  public.replace_knowledge_chunks(
    'item', 'd0000000-0000-0000-0000-000000000012',
    jsonb_build_array(
      jsonb_build_object(
        'chunk_index', 0, 'content', 'Wifi updated', 'content_hash', 'h3',
        'embedding', null::jsonb))),
  1,
  'a second replace returns its own count'
);

select results_eq(
  $$select chunk_index, content from public.knowledge_chunks
    where source_type = 'item'
      and source_id = 'd0000000-0000-0000-0000-000000000012'$$,
  $$values (0, 'Wifi updated'::text)$$,
  'replace swaps the whole chunk set'
);

-- ---------------------------------------------------------------------------
-- Media chunks are always stay_only; a non-live source only deletes.
-- ---------------------------------------------------------------------------

select is(
  public.replace_knowledge_chunks(
    'media', 'd0000000-0000-0000-0000-0000000000aa',
    jsonb_build_array(
      jsonb_build_object(
        'chunk_index', 0, 'content', 'Pool photo', 'content_hash', 'm1',
        'embedding', null::jsonb))),
  1,
  'published media accepts chunks'
);

select is(
  (select visibility::text from public.knowledge_chunks
    where source_id = 'd0000000-0000-0000-0000-0000000000aa'),
  'stay_only',
  'media chunks are stay_only'
);

select is(
  public.replace_knowledge_chunks(
    'media', 'd0000000-0000-0000-0000-0000000000ab',
    jsonb_build_array(
      jsonb_build_object(
        'chunk_index', 0, 'content', 'x', 'content_hash', 'x',
        'embedding', null::jsonb))),
  0,
  'unpublished media inserts nothing'
);

select is(
  public.replace_knowledge_chunks(
    'item', 'd0000000-0000-0000-0000-000000000099',
    jsonb_build_array(
      jsonb_build_object(
        'chunk_index', 0, 'content', 'x', 'content_hash', 'x',
        'embedding', null::jsonb))),
  0,
  'a missing source inserts nothing'
);

-- ---------------------------------------------------------------------------
-- delete_knowledge_chunks drops the set.
-- ---------------------------------------------------------------------------

select public.delete_knowledge_chunks(
  'media', 'd0000000-0000-0000-0000-0000000000aa');

select is(
  (select count(*)::int from public.knowledge_chunks
    where source_type = 'media'
      and source_id = 'd0000000-0000-0000-0000-0000000000aa'),
  0,
  'delete_knowledge_chunks removes the set'
);

-- ---------------------------------------------------------------------------
-- Triggers (as postgres): visibility sync, item delete, media unpublish and
-- delete, property delete.
-- ---------------------------------------------------------------------------

set local role postgres;

update public.knowledge_items
  set visibility = 'public'
  where id = 'd0000000-0000-0000-0000-000000000012';

select is(
  (select visibility::text from public.knowledge_chunks
    where source_id = 'd0000000-0000-0000-0000-000000000012'),
  'public',
  'visibility trigger syncs chunk visibility'
);

update public.knowledge_items
  set deleted_at = now()
  where id = 'd0000000-0000-0000-0000-000000000012';

select is(
  (select count(*)::int from public.knowledge_chunks
    where source_type = 'item'
      and source_id = 'd0000000-0000-0000-0000-000000000012'),
  0,
  'soft-deleting an item deletes its chunks'
);

select tests.as_service_role ();
select public.replace_knowledge_chunks(
  'media', 'd0000000-0000-0000-0000-0000000000aa',
  jsonb_build_array(
    jsonb_build_object(
      'chunk_index', 0, 'content', 'Pool photo', 'content_hash', 'm1',
      'embedding', null::jsonb)));
select public.replace_knowledge_chunks(
  'media', 'd0000000-0000-0000-0000-0000000000ac',
  jsonb_build_array(
    jsonb_build_object(
      'chunk_index', 0, 'content', 'Tour video', 'content_hash', 'm2',
      'embedding', null::jsonb)));

set local role postgres;

update public.media_assets
  set status = 'needs_review'
  where id = 'd0000000-0000-0000-0000-0000000000aa';

select is(
  (select count(*)::int from public.knowledge_chunks
    where source_type = 'media'
      and source_id = 'd0000000-0000-0000-0000-0000000000aa'),
  0,
  'unpublishing media deletes its chunks'
);

update public.media_assets
  set deleted_at = now()
  where id = 'd0000000-0000-0000-0000-0000000000ac';

select is(
  (select count(*)::int from public.knowledge_chunks
    where source_type = 'media'
      and source_id = 'd0000000-0000-0000-0000-0000000000ac'),
  0,
  'deleting media deletes its chunks'
);

select tests.as_service_role ();
select public.replace_knowledge_chunks(
  'item', 'd0000000-0000-0000-0000-000000000022',
  jsonb_build_array(
    jsonb_build_object(
      'chunk_index', 0, 'content', 'Other item', 'content_hash', 'o1',
      'embedding', null::jsonb)));

set local role postgres;

update public.properties
  set deleted_at = now()
  where id = 'd0000000-0000-0000-0000-000000000020';

select is(
  (select count(*)::int from public.knowledge_chunks
    where property_id = 'd0000000-0000-0000-0000-000000000020'),
  0,
  'deleting a property deletes all of its chunks'
);

-- ---------------------------------------------------------------------------
-- list_index_drift: missing chunks, stale chunks, missing embeddings and
-- orphans.
-- ---------------------------------------------------------------------------

-- Fresh fixtures on the live property:
--  - item A: live, no chunks -> drift
--  - item B: chunks older than a section rename -> drift
--  - item C: fresh chunk with a null embedding -> drift only with flag
--  - orphan chunk with no source -> drift
insert into public.knowledge_items (
  id, property_id, section_id, type, title, visibility
)
values
  (
    'd0000000-0000-0000-0000-000000000030',
    'd0000000-0000-0000-0000-000000000010',
    'd0000000-0000-0000-0000-000000000011',
    'faq', 'No chunks', 'public'
  ),
  (
    'd0000000-0000-0000-0000-000000000031',
    'd0000000-0000-0000-0000-000000000010',
    'd0000000-0000-0000-0000-000000000011',
    'faq', 'Stale chunks', 'public'
  ),
  (
    'd0000000-0000-0000-0000-000000000032',
    'd0000000-0000-0000-0000-000000000010',
    null,
    'faq', 'No embedding', 'public'
  );

insert into public.knowledge_chunks (
  property_id, source_type, source_id, chunk_index, content,
  content_hash, embedding, visibility, created_at
)
values
  (
    'd0000000-0000-0000-0000-000000000010', 'item',
    'd0000000-0000-0000-0000-000000000031', 0, 'old chunk', 's1', null,
    'public', now() - interval '2 hours'
  ),
  (
    'd0000000-0000-0000-0000-000000000010', 'item',
    'd0000000-0000-0000-0000-000000000032', 0, 'fresh chunk', 's2', null,
    'public', now()
  ),
  (
    'd0000000-0000-0000-0000-000000000010', 'item',
    'd0000000-0000-0000-0000-0000000000ff', 0, 'orphan', 's3', null,
    'public', now()
  );

-- Item B's chunks predate the section rename.
update public.sections
  set name = 'Renamed kitchen'
  where id = 'd0000000-0000-0000-0000-000000000011';

select tests.as_service_role ();

select ok(
  exists (
    select 1 from public.list_index_drift(200, false)
    where source_id = 'd0000000-0000-0000-0000-000000000030'
  ),
  'a live item with no chunks drifts'
);

select ok(
  exists (
    select 1 from public.list_index_drift(200, false)
    where source_id = 'd0000000-0000-0000-0000-000000000031'
  ),
  'chunks older than the section rename drift'
);

select ok(
  not exists (
    select 1 from public.list_index_drift(200, false)
    where source_id = 'd0000000-0000-0000-0000-000000000032'
  ),
  'null embeddings are ignored without the flag'
);

select ok(
  exists (
    select 1 from public.list_index_drift(200, true)
    where source_id = 'd0000000-0000-0000-0000-000000000032'
  ),
  'null embeddings drift when a key is configured'
);

select ok(
  exists (
    select 1 from public.list_index_drift(200, false)
    where source_id = 'd0000000-0000-0000-0000-0000000000ff'
  ),
  'orphaned chunks drift so the job can delete them'
);

select ok(
  not exists (
    select 1 from public.list_index_drift(200, false)
    where source_id = 'd0000000-0000-0000-0000-000000000022'
  ),
  'a source on a deleted property leaves no chunks and no drift'
);

select * from finish();
rollback;
