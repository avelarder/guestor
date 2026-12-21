-- Ask-me-anything retrieval (issue #20): hybrid pgvector + full-text
-- search over knowledge_chunks with Reciprocal Rank Fusion, plus the
-- conversation lookup index used by /api/ask.

-- ---------------------------------------------------------------------------
-- match_knowledge_chunks: combines a full-text list (OR of the query's
-- lexemes, so a natural-language question matches any meaningful word) and,
-- when an embedding is given, a cosine-distance vector list. The two ranked
-- lists are fused with RRF (k = 60, 20 candidates per list). Results are
-- always scoped to one property; stay_only chunks are excluded unless the
-- caller asks for them (every current caller holds a verified stay).
-- ---------------------------------------------------------------------------

create or replace function public.match_knowledge_chunks (
  p_property_id uuid,
  p_query text,
  p_query_embedding extensions.vector(1536) default null,
  p_include_stay_only boolean default false,
  p_limit integer default 6
)
returns table (
  chunk_id uuid,
  source_type public.chunk_source_type,
  source_id uuid,
  chunk_index integer,
  content text,
  visibility public.visibility,
  score double precision
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tsquery tsquery;
begin
  -- OR of the query's lexemes; quoted operands keep odd characters safe.
  select to_tsquery('simple', string_agg(quote_literal(lexeme), ' | '))
    into v_tsquery
    from unnest(pg_catalog.tsvector_to_array(
      to_tsvector('simple', p_query))) as lexeme;

  return query
  with fts as (
    select c.id,
           row_number() over (
             order by ts_rank_cd(c.tsv, v_tsquery) desc
           ) as rnk
      from public.knowledge_chunks c
     where v_tsquery is not null
       and c.property_id = p_property_id
       and c.deleted_at is null
       and (p_include_stay_only or c.visibility = 'public')
       and c.tsv @@ v_tsquery
     order by ts_rank_cd(c.tsv, v_tsquery) desc
     limit 20
  ),
  vec as (
    select c.id,
           row_number() over (
             order by c.embedding operator(extensions.<=>) p_query_embedding
           ) as rnk
      from public.knowledge_chunks c
     where p_query_embedding is not null
       and c.property_id = p_property_id
       and c.deleted_at is null
       and (p_include_stay_only or c.visibility = 'public')
       and c.embedding is not null
     order by c.embedding operator(extensions.<=>) p_query_embedding
     limit 20
  ),
  fused as (
    select l.id,
           sum(1.0 / (60 + l.rnk))::double precision as rrf_score
      from (
        select id, rnk from fts
        union all
        select id, rnk from vec
      ) l
     group by l.id
  )
  select c.id, c.source_type, c.source_id, c.chunk_index, c.content,
         c.visibility, f.rrf_score
    from fused f
    join public.knowledge_chunks c on c.id = f.id
   order by f.rrf_score desc
   limit least(greatest(p_limit, 1), 20);
end;
$$;

-- ---------------------------------------------------------------------------
-- /api/ask validates a client-supplied conversation id against
-- (stay_id, kind): one conversation per chat, not per stay.
-- ---------------------------------------------------------------------------

create index conversations_stay_id_kind_idx
  on public.conversations (stay_id, kind)
  where deleted_at is null;

-- ---------------------------------------------------------------------------
-- Only service_role may run retrieval.
-- ---------------------------------------------------------------------------

revoke all on function public.match_knowledge_chunks (
  uuid, text, extensions.vector, boolean, integer
) from public, anon, authenticated;

grant execute on function public.match_knowledge_chunks (
  uuid, text, extensions.vector, boolean, integer
) to service_role;
