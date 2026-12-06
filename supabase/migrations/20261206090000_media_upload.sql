-- Media upload (issue #14): private `media` storage bucket, Mux upload
-- linkage and a kind/source check on media_assets.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'media',
  'media',
  false,
  15728640,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

alter table public.media_assets
  add column mux_upload_id text;

create unique index media_assets_mux_upload_id_key
  on public.media_assets (mux_upload_id)
  where mux_upload_id is not null;

alter table public.media_assets
  add constraint media_assets_kind_source_check
  check (
    (kind = 'image' and storage_path is not null)
    or (kind = 'video' and mux_upload_id is not null)
  );
