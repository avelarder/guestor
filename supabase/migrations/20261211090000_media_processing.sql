-- Media processing pipeline (issue #15): terminal `failed` status, AI
-- caption fields, dimensions and the sweeper index on media_assets.

alter type public.media_status add value 'failed';

alter table public.media_assets
  add column ai_visible_items text[] not null default '{}',
  add column processing_error text,
  add column width integer,
  add column height integer;

alter table public.media_assets
  add constraint media_assets_width_positive_check
  check (width is null or width > 0),
  add constraint media_assets_height_positive_check
  check (height is null or height > 0);

create index media_assets_status_created_at_idx
  on public.media_assets (status, created_at)
  where deleted_at is null;
