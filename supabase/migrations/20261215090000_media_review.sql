-- Media review queue (issue #16): reviewed_at, the published
-- caption/alt check and the column grant that lets owners pick a cover.

alter table public.media_assets
  add column reviewed_at timestamptz;

alter table public.media_assets
  add constraint media_assets_published_caption_check
  check (
    status <> 'published'
    or (
      nullif(btrim(caption), '') is not null
      and nullif(btrim(alt), '') is not null
    )
  );

-- cover_media_id was excluded from the column-level update grant in
-- 20261202120000_property_management.sql. Setting the cover goes through
-- the RLS client (properties_owner_all still applies), so grant it back.
grant update (cover_media_id) on public.properties to authenticated;
