-- Core schema for Guest Onboarding (issue #3).
-- RLS is intentionally NOT enabled here; that lands with #4.

create extension if not exists vector with schema extensions;
create extension if not exists supabase_vault with schema vault;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------

create type public.app_locale as enum ('en', 'es', 'fr', 'de', 'pt', 'it');
create type public.section_kind as enum ('inside', 'outside');
create type public.knowledge_type as enum (
  'instruction',
  'schedule',
  'item_location',
  'appliance',
  'contact',
  'rule',
  'emergency',
  'faq'
);
create type public.visibility as enum ('public', 'stay_only');
create type public.chunk_source_type as enum ('item', 'media');
create type public.media_kind as enum ('image', 'video');
create type public.media_status as enum (
  'uploaded',
  'processing',
  'needs_review',
  'published',
  'rejected'
);
create type public.stay_source as enum ('manual', 'ical');
create type public.stay_status as enum ('active', 'cancelled', 'expired');
create type public.ical_provider as enum ('airbnb', 'booking', 'vrbo', 'other');
create type public.conversation_kind as enum ('ai', 'host');
create type public.conversation_status as enum ('open', 'closed');
create type public.message_role as enum ('guest', 'assistant', 'host');
create type public.notification_channel as enum ('whatsapp', 'sms');
create type public.notification_event as enum (
  'host_message',
  'low_feedback',
  'unanswered_question',
  'brute_force',
  'ical_error'
);
create type public.notification_status as enum ('pending', 'sent', 'failed');

-- ---------------------------------------------------------------------------
-- Shared updated_at trigger
-- ---------------------------------------------------------------------------

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tables (dependency order)
-- ---------------------------------------------------------------------------

create table public.admins (
  id uuid primary key references auth.users (id) on delete restrict,
  name text,
  phone text,
  whatsapp_opt_in boolean not null default false,
  notification_prefs jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.properties (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.admins (id) on delete restrict,
  slug text not null,
  name text not null,
  address text,
  lat double precision,
  lng double precision,
  city text,
  timezone text not null,
  default_locale public.app_locale not null default 'en',
  wifi_ssid text,
  wifi_secret_id uuid,
  cover_media_id uuid,
  checkin_time time,
  checkout_time time,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint properties_slug_key unique (slug)
);

create table public.sections (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete restrict,
  name text not null,
  icon text,
  kind public.section_kind not null,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.knowledge_items (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete restrict,
  section_id uuid references public.sections (id) on delete restrict,
  type public.knowledge_type not null,
  title text not null,
  body_md text not null default '',
  data jsonb not null default '{}',
  schedule jsonb,
  visibility public.visibility not null default 'public',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.media_assets (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete restrict,
  section_id uuid not null references public.sections (id) on delete restrict,
  kind public.media_kind not null,
  storage_path text,
  mux_asset_id text,
  mux_playback_id text,
  status public.media_status not null default 'uploaded',
  ai_caption text,
  ai_tags text[] not null default '{}',
  caption text,
  alt text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

alter table public.properties
  add constraint properties_cover_media_id_fkey
  foreign key (cover_media_id) references public.media_assets (id) on delete restrict;

create table public.knowledge_chunks (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete restrict,
  source_type public.chunk_source_type not null,
  source_id uuid not null,
  chunk_index integer not null,
  content text not null,
  tsv tsvector generated always as (to_tsvector('simple', content)) stored,
  embedding extensions.vector(1536),
  visibility public.visibility not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create unique index knowledge_chunks_source_key
  on public.knowledge_chunks (source_type, source_id, chunk_index)
  where deleted_at is null;

create table public.translations (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null,
  entity_id uuid not null,
  locale public.app_locale not null,
  source_hash text not null,
  content jsonb not null,
  is_override boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create unique index translations_entity_key
  on public.translations (entity_type, entity_id, locale)
  where deleted_at is null;

create table public.stays (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete restrict,
  code_hash text not null,
  check_in timestamptz not null,
  check_out timestamptz not null,
  guest_name text,
  guest_phone text,
  source public.stay_source not null default 'manual',
  external_uid text,
  status public.stay_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint stays_id_property_id_key unique (id, property_id),
  constraint stays_check_out_after_check_in check (check_out > check_in)
);

create unique index stays_property_code_hash_active_key
  on public.stays (property_id, code_hash)
  where status = 'active' and deleted_at is null;

create unique index stays_property_external_uid_key
  on public.stays (property_id, external_uid)
  where external_uid is not null and deleted_at is null;

create index stays_property_id_check_out_idx
  on public.stays (property_id, check_out);

create table public.ical_feeds (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete restrict,
  url_secret_id uuid not null,
  provider public.ical_provider not null,
  last_synced_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.guest_sessions (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete restrict,
  stay_id uuid not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  locale public.app_locale,
  wizard_state jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint guest_sessions_stay_id_property_id_fkey
    foreign key (stay_id, property_id)
    references public.stays (id, property_id) on delete restrict
);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete restrict,
  stay_id uuid not null,
  kind public.conversation_kind not null,
  status public.conversation_status not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint conversations_stay_id_property_id_fkey
    foreign key (stay_id, property_id)
    references public.stays (id, property_id) on delete restrict,
  constraint conversations_id_property_id_key unique (id, property_id)
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete restrict,
  conversation_id uuid not null,
  role public.message_role not null,
  content text not null,
  citations jsonb not null default '[]',
  media_ids uuid[] not null default '{}',
  confidence real,
  suggested_reply text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint messages_conversation_id_property_id_fkey
    foreign key (conversation_id, property_id)
    references public.conversations (id, property_id) on delete restrict,
  constraint messages_confidence_check
    check (confidence is null or (confidence >= 0 and confidence <= 1))
);

create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete restrict,
  stay_id uuid not null,
  section_id uuid references public.sections (id) on delete restrict,
  rating smallint not null,
  text text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint feedback_stay_id_property_id_fkey
    foreign key (stay_id, property_id)
    references public.stays (id, property_id) on delete restrict,
  constraint feedback_rating_check check (rating between 1 and 5)
);

create table public.unanswered_questions (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete restrict,
  stay_id uuid not null,
  question text not null,
  locale public.app_locale not null,
  resolved_item_id uuid references public.knowledge_items (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint unanswered_questions_stay_id_property_id_fkey
    foreign key (stay_id, property_id)
    references public.stays (id, property_id) on delete restrict
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references public.admins (id) on delete restrict,
  channel public.notification_channel not null,
  event public.notification_event not null,
  payload jsonb not null default '{}',
  status public.notification_status not null default 'pending',
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete restrict,
  month date not null,
  tokens_in bigint not null default 0,
  tokens_out bigint not null default 0,
  cost numeric(12, 6) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint ai_usage_month_first_day_check
    check (month = date_trunc('month', month)::date)
);

create unique index ai_usage_property_month_key
  on public.ai_usage (property_id, month)
  where deleted_at is null;

-- ---------------------------------------------------------------------------
-- FK indexes (one btree per FK column) + search indexes
-- ---------------------------------------------------------------------------

create index properties_owner_id_idx on public.properties (owner_id);
create index properties_cover_media_id_idx on public.properties (cover_media_id);

create index sections_property_id_idx on public.sections (property_id);

create index knowledge_items_property_id_idx on public.knowledge_items (property_id);
create index knowledge_items_section_id_idx on public.knowledge_items (section_id);

create index media_assets_property_id_idx on public.media_assets (property_id);
create index media_assets_section_id_idx on public.media_assets (section_id);

create index knowledge_chunks_property_id_idx on public.knowledge_chunks (property_id);
create index knowledge_chunks_embedding_hnsw_idx
  on public.knowledge_chunks
  using hnsw (embedding extensions.vector_cosine_ops);
create index knowledge_chunks_tsv_gin_idx
  on public.knowledge_chunks
  using gin (tsv);

create index stays_property_id_idx on public.stays (property_id);

create index ical_feeds_property_id_idx on public.ical_feeds (property_id);

create index guest_sessions_property_id_idx on public.guest_sessions (property_id);
create index guest_sessions_stay_id_idx on public.guest_sessions (stay_id);

create index conversations_property_id_idx on public.conversations (property_id);
create index conversations_stay_id_idx on public.conversations (stay_id);

create index messages_property_id_idx on public.messages (property_id);
create index messages_conversation_id_idx on public.messages (conversation_id);

create index feedback_property_id_idx on public.feedback (property_id);
create index feedback_stay_id_idx on public.feedback (stay_id);
create index feedback_section_id_idx on public.feedback (section_id);

create index unanswered_questions_property_id_idx on public.unanswered_questions (property_id);
create index unanswered_questions_stay_id_idx on public.unanswered_questions (stay_id);
create index unanswered_questions_resolved_item_id_idx
  on public.unanswered_questions (resolved_item_id);

create index notifications_admin_id_idx on public.notifications (admin_id);

create index ai_usage_property_id_idx on public.ai_usage (property_id);

-- ---------------------------------------------------------------------------
-- updated_at triggers on all 16 tables
-- ---------------------------------------------------------------------------

create trigger set_updated_at before update on public.admins
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.properties
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.sections
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.knowledge_items
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.knowledge_chunks
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.media_assets
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.translations
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.stays
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.ical_feeds
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.guest_sessions
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.conversations
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.messages
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.feedback
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.unanswered_questions
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.notifications
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.ai_usage
  for each row execute function public.set_updated_at();
