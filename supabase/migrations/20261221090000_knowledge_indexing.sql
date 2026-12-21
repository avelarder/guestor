-- Knowledge indexing pipeline (issue #19): content_hash for embedding
-- reuse, service-role RPCs that replace/delete a source's chunk set and
-- list index drift for the hourly reconciler, and triggers that keep
-- chunk visibility and existence in sync the moment the source changes.

alter table public.knowledge_chunks
  add column content_hash text not null;

-- ---------------------------------------------------------------------------
-- replace_knowledge_chunks: hard-deletes the source's chunk set, then inserts
-- the new set when the source is still live. property_id and visibility are
-- always taken from the source row, never from the caller. The source row is
-- locked so a concurrent visibility trigger can't interleave with the swap.
-- Returns the number of chunks inserted (0 when the source is not live).
-- ---------------------------------------------------------------------------

create or replace function public.replace_knowledge_chunks (
  p_source_type public.chunk_source_type,
  p_source_id uuid,
  p_chunks jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_property_id uuid;
  v_visibility public.visibility;
  v_chunk record;
  v_count integer := 0;
begin
  if p_source_type = 'item' then
    select i.property_id, i.visibility
      into v_property_id, v_visibility
      from public.knowledge_items i
      join public.properties p
        on p.id = i.property_id and p.deleted_at is null
    where i.id = p_source_id
      and i.deleted_at is null
    for update of i;
  else
    select m.property_id, 'stay_only'::public.visibility
      into v_property_id, v_visibility
      from public.media_assets m
      join public.properties p
        on p.id = m.property_id and p.deleted_at is null
    where m.id = p_source_id
      and m.deleted_at is null
      and m.status = 'published'
    for update of m;
  end if;

  delete from public.knowledge_chunks
    where source_type = p_source_type
      and source_id = p_source_id;

  if v_property_id is null then
    return 0;
  end if;

  for v_chunk in select value from jsonb_array_elements(p_chunks) loop
    insert into public.knowledge_chunks (
      property_id,
      source_type,
      source_id,
      chunk_index,
      content,
      content_hash,
      embedding,
      visibility
    )
    values (
      v_property_id,
      p_source_type,
      p_source_id,
      (v_chunk.value ->> 'chunk_index')::integer,
      v_chunk.value ->> 'content',
      v_chunk.value ->> 'content_hash',
      case
        when v_chunk.value -> 'embedding' is null
          or v_chunk.value -> 'embedding' = 'null'::jsonb
          then null
        else (v_chunk.value ->> 'embedding')::extensions.vector
      end,
      v_visibility
    );
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- delete_knowledge_chunks: drops the whole chunk set of one source.
-- ---------------------------------------------------------------------------

create or replace function public.delete_knowledge_chunks (
  p_source_type public.chunk_source_type,
  p_source_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.knowledge_chunks
    where source_type = p_source_type
      and source_id = p_source_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- list_index_drift: sources the reconciler must re-queue. Drift means: a live
-- source with no chunks, chunks older than the source or its section (a
-- rename changes the prefix; chunk.created_at is used because the visibility
-- trigger bumps updated_at), chunks with a null embedding (only when a key
-- is configured), and orphaned chunks whose source is gone or not live.
-- section_id/kind are returned so the reconciler can rebuild the
-- media.approved payload without a second lookup.
-- ---------------------------------------------------------------------------

create or replace function public.list_index_drift (
  p_limit integer,
  p_include_missing_embeddings boolean
)
returns table (
  source_type public.chunk_source_type,
  source_id uuid,
  property_id uuid,
  section_id uuid,
  kind public.media_kind
)
language sql
security definer
set search_path = ''
as $$
  with live_items as (
    select i.id, i.property_id, i.section_id, i.updated_at
      from public.knowledge_items i
      join public.properties p
        on p.id = i.property_id and p.deleted_at is null
    where i.deleted_at is null
  ),
  live_media as (
    select m.id, m.property_id, m.section_id, m.updated_at, m.kind
      from public.media_assets m
      join public.properties p
        on p.id = m.property_id and p.deleted_at is null
    where m.deleted_at is null
      and m.status = 'published'
  )
  select *
    from (
      -- live sources with no chunks at all
      select 'item'::public.chunk_source_type, i.id, i.property_id,
             null::uuid, null::public.media_kind
        from live_items i
        where not exists (
          select 1 from public.knowledge_chunks c
            where c.source_type = 'item' and c.source_id = i.id
        )
      union
      select 'media'::public.chunk_source_type, m.id, m.property_id,
             m.section_id, m.kind
        from live_media m
        where not exists (
          select 1 from public.knowledge_chunks c
            where c.source_type = 'media' and c.source_id = m.id
        )
      union
      -- live sources whose oldest chunk predates the source or its section
      select 'item'::public.chunk_source_type, i.id, i.property_id,
             null::uuid, null::public.media_kind
        from live_items i
        left join public.sections s on s.id = i.section_id
        where (
          select min(c.created_at) from public.knowledge_chunks c
            where c.source_type = 'item' and c.source_id = i.id
        ) < greatest(i.updated_at, coalesce(s.updated_at, i.updated_at))
      union
      select 'media'::public.chunk_source_type, m.id, m.property_id,
             m.section_id, m.kind
        from live_media m
        left join public.sections s on s.id = m.section_id
        where (
          select min(c.created_at) from public.knowledge_chunks c
            where c.source_type = 'media' and c.source_id = m.id
        ) < greatest(m.updated_at, coalesce(s.updated_at, m.updated_at))
      union
      -- live sources with a missing embedding (only when a key exists)
      select 'item'::public.chunk_source_type, i.id, i.property_id,
             null::uuid, null::public.media_kind
        from live_items i
        where p_include_missing_embeddings
          and exists (
            select 1 from public.knowledge_chunks c
              where c.source_type = 'item'
                and c.source_id = i.id
                and c.embedding is null
          )
      union
      select 'media'::public.chunk_source_type, m.id, m.property_id,
             m.section_id, m.kind
        from live_media m
        where p_include_missing_embeddings
          and exists (
            select 1 from public.knowledge_chunks c
              where c.source_type = 'media'
                and c.source_id = m.id
                and c.embedding is null
          )
      union
      -- orphaned chunks: source missing, deleted or no longer live
      select c.source_type, c.source_id, c.property_id,
             ma.section_id, ma.kind
        from public.knowledge_chunks c
        left join public.media_assets ma
          on c.source_type = 'media' and ma.id = c.source_id
        where not exists (
            select 1 from live_items i
              where c.source_type = 'item' and i.id = c.source_id
          )
          and not exists (
            select 1 from live_media m
              where c.source_type = 'media' and m.id = c.source_id
          )
    ) drift
  limit p_limit;
$$;

-- ---------------------------------------------------------------------------
-- Triggers: security-critical sync (visibility, deletion) happens in the
-- database so a failed or delayed job can never leave a stale chunk.
-- ---------------------------------------------------------------------------

create or replace function public.sync_chunks_on_item_update ()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.deleted_at is null and new.deleted_at is not null then
    delete from public.knowledge_chunks
      where source_type = 'item' and source_id = new.id;
  elsif new.deleted_at is null
    and new.visibility is distinct from old.visibility then
    update public.knowledge_chunks
      set visibility = new.visibility
      where source_type = 'item' and source_id = new.id;
  end if;
  return new;
end;
$$;

create trigger knowledge_chunks_item_sync
  after update on public.knowledge_items
  for each row execute function public.sync_chunks_on_item_update ();

create or replace function public.sync_chunks_on_media_update ()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (old.status = 'published' and new.status <> 'published')
    or (old.deleted_at is null and new.deleted_at is not null) then
    delete from public.knowledge_chunks
      where source_type = 'media' and source_id = new.id;
  end if;
  return new;
end;
$$;

create trigger knowledge_chunks_media_sync
  after update on public.media_assets
  for each row execute function public.sync_chunks_on_media_update ();

create or replace function public.sync_chunks_on_property_update ()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.deleted_at is null and new.deleted_at is not null then
    delete from public.knowledge_chunks
      where property_id = new.id;
  end if;
  return new;
end;
$$;

create trigger knowledge_chunks_property_sync
  after update on public.properties
  for each row execute function public.sync_chunks_on_property_update ();

-- ---------------------------------------------------------------------------
-- Only service_role may call the indexing RPCs.
-- ---------------------------------------------------------------------------

revoke all on function public.replace_knowledge_chunks (
  public.chunk_source_type, uuid, jsonb
) from public, anon, authenticated;
revoke all on function public.delete_knowledge_chunks (
  public.chunk_source_type, uuid
) from public, anon, authenticated;
revoke all on function public.list_index_drift (
  integer, boolean
) from public, anon, authenticated;

grant execute on function public.replace_knowledge_chunks (
  public.chunk_source_type, uuid, jsonb
) to service_role;
grant execute on function public.delete_knowledge_chunks (
  public.chunk_source_type, uuid
) to service_role;
grant execute on function public.list_index_drift (
  integer, boolean
) to service_role;
