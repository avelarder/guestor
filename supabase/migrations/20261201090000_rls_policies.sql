-- RLS policies, least-privilege grants and tenant-safe references (issue #4).
-- Every public table gets RLS keyed on properties.owner_id = auth.uid().
-- Guests never touch the DB: the anon role keeps no privileges and no policies.

-- ---------------------------------------------------------------------------
-- Schema hardening: property_id on translations + composite same-property FKs
-- ---------------------------------------------------------------------------

alter table public.translations
  add column property_id uuid not null
    references public.properties (id) on delete restrict;

create index translations_property_id_idx on public.translations (property_id);

-- (id, property_id) uniqueness needed as composite FK targets.
alter table public.sections
  add constraint sections_id_property_id_key unique (id, property_id);
alter table public.knowledge_items
  add constraint knowledge_items_id_property_id_key unique (id, property_id);
alter table public.media_assets
  add constraint media_assets_id_property_id_key unique (id, property_id);

-- Replace single-column FKs with composite FKs so a row can never reference a
-- row belonging to a different property. MATCH SIMPLE keeps NULLs allowed.
alter table public.knowledge_items
  drop constraint knowledge_items_section_id_fkey,
  add constraint knowledge_items_section_id_property_id_fkey
    foreign key (section_id, property_id)
    references public.sections (id, property_id) on delete restrict;

alter table public.media_assets
  drop constraint media_assets_section_id_fkey,
  add constraint media_assets_section_id_property_id_fkey
    foreign key (section_id, property_id)
    references public.sections (id, property_id) on delete restrict;

alter table public.feedback
  drop constraint feedback_section_id_fkey,
  add constraint feedback_section_id_property_id_fkey
    foreign key (section_id, property_id)
    references public.sections (id, property_id) on delete restrict;

alter table public.unanswered_questions
  drop constraint unanswered_questions_resolved_item_id_fkey,
  add constraint unanswered_questions_resolved_item_id_property_id_fkey
    foreign key (resolved_item_id, property_id)
    references public.knowledge_items (id, property_id) on delete restrict;

alter table public.properties
  drop constraint properties_cover_media_id_fkey,
  add constraint properties_cover_media_id_id_fkey
    foreign key (cover_media_id, id)
    references public.media_assets (id, property_id) on delete restrict;

-- ---------------------------------------------------------------------------
-- Privileges: strip everything, then grant the authenticated matrix only
-- ---------------------------------------------------------------------------

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, authenticated;

alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on functions from anon, authenticated;

-- The updated_at trigger runs as the invoking role, so authenticated needs
-- EXECUTE on it back or every granted UPDATE would fail.
grant execute on function public.set_updated_at () to authenticated;

grant select, insert, update on public.properties to authenticated;
grant select, insert, update on public.sections to authenticated;
grant select, insert, update on public.knowledge_items to authenticated;
grant select, insert, update on public.media_assets to authenticated;
grant select, insert, update on public.translations to authenticated;
grant select, insert, update on public.stays to authenticated;
grant select, insert, update on public.ical_feeds to authenticated;

grant select on public.admins to authenticated;
grant update (name, phone, whatsapp_opt_in, notification_prefs)
  on public.admins to authenticated;

grant select on public.guest_sessions to authenticated;
grant update (revoked_at) on public.guest_sessions to authenticated;

grant select on public.conversations to authenticated;
grant update (status) on public.conversations to authenticated;

grant select, insert on public.messages to authenticated;

grant select on public.unanswered_questions to authenticated;
grant update (resolved_item_id) on public.unanswered_questions to authenticated;

grant select on public.knowledge_chunks to authenticated;
grant select on public.ai_usage to authenticated;
grant select on public.feedback to authenticated;
grant select on public.notifications to authenticated;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.admins enable row level security;
alter table public.properties enable row level security;
alter table public.sections enable row level security;
alter table public.knowledge_items enable row level security;
alter table public.knowledge_chunks enable row level security;
alter table public.media_assets enable row level security;
alter table public.translations enable row level security;
alter table public.stays enable row level security;
alter table public.ical_feeds enable row level security;
alter table public.guest_sessions enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.feedback enable row level security;
alter table public.unanswered_questions enable row level security;
alter table public.notifications enable row level security;
alter table public.ai_usage enable row level security;

-- admins: an admin can only see and edit their own profile row.
create policy admins_select_own on public.admins
  for select to authenticated
  using (id = (select auth.uid ()));

create policy admins_update_own on public.admins
  for update to authenticated
  using (id = (select auth.uid ()))
  with check (id = (select auth.uid ()));

-- properties: owners only.
create policy properties_owner_all on public.properties
  for all to authenticated
  using (owner_id = (select auth.uid ()))
  with check (owner_id = (select auth.uid ()));

-- Property-scoped tables with full select/insert/update for the owner.
create policy sections_owner_all on public.sections
  for all to authenticated
  using (
    exists (
      select 1 from public.properties p
      where p.id = sections.property_id
        and p.owner_id = (select auth.uid ())
    )
  )
  with check (
    exists (
      select 1 from public.properties p
      where p.id = sections.property_id
        and p.owner_id = (select auth.uid ())
    )
  );

create policy knowledge_items_owner_all on public.knowledge_items
  for all to authenticated
  using (
    exists (
      select 1 from public.properties p
      where p.id = knowledge_items.property_id
        and p.owner_id = (select auth.uid ())
    )
  )
  with check (
    exists (
      select 1 from public.properties p
      where p.id = knowledge_items.property_id
        and p.owner_id = (select auth.uid ())
    )
  );

create policy media_assets_owner_all on public.media_assets
  for all to authenticated
  using (
    exists (
      select 1 from public.properties p
      where p.id = media_assets.property_id
        and p.owner_id = (select auth.uid ())
    )
  )
  with check (
    exists (
      select 1 from public.properties p
      where p.id = media_assets.property_id
        and p.owner_id = (select auth.uid ())
    )
  );

create policy translations_owner_all on public.translations
  for all to authenticated
  using (
    exists (
      select 1 from public.properties p
      where p.id = translations.property_id
        and p.owner_id = (select auth.uid ())
    )
  )
  with check (
    exists (
      select 1 from public.properties p
      where p.id = translations.property_id
        and p.owner_id = (select auth.uid ())
    )
  );

create policy stays_owner_all on public.stays
  for all to authenticated
  using (
    exists (
      select 1 from public.properties p
      where p.id = stays.property_id
        and p.owner_id = (select auth.uid ())
    )
  )
  with check (
    exists (
      select 1 from public.properties p
      where p.id = stays.property_id
        and p.owner_id = (select auth.uid ())
    )
  );

create policy ical_feeds_owner_all on public.ical_feeds
  for all to authenticated
  using (
    exists (
      select 1 from public.properties p
      where p.id = ical_feeds.property_id
        and p.owner_id = (select auth.uid ())
    )
  )
  with check (
    exists (
      select 1 from public.properties p
      where p.id = ical_feeds.property_id
        and p.owner_id = (select auth.uid ())
    )
  );

-- Limited-update tables: column grants restrict what can change.
create policy guest_sessions_owner_select on public.guest_sessions
  for select to authenticated
  using (
    exists (
      select 1 from public.properties p
      where p.id = guest_sessions.property_id
        and p.owner_id = (select auth.uid ())
    )
  );

create policy guest_sessions_owner_update on public.guest_sessions
  for update to authenticated
  using (
    exists (
      select 1 from public.properties p
      where p.id = guest_sessions.property_id
        and p.owner_id = (select auth.uid ())
    )
  )
  with check (
    exists (
      select 1 from public.properties p
      where p.id = guest_sessions.property_id
        and p.owner_id = (select auth.uid ())
    )
  );

create policy conversations_owner_select on public.conversations
  for select to authenticated
  using (
    exists (
      select 1 from public.properties p
      where p.id = conversations.property_id
        and p.owner_id = (select auth.uid ())
    )
  );

create policy conversations_owner_update on public.conversations
  for update to authenticated
  using (
    exists (
      select 1 from public.properties p
      where p.id = conversations.property_id
        and p.owner_id = (select auth.uid ())
    )
  )
  with check (
    exists (
      select 1 from public.properties p
      where p.id = conversations.property_id
        and p.owner_id = (select auth.uid ())
    )
  );

create policy unanswered_questions_owner_select on public.unanswered_questions
  for select to authenticated
  using (
    exists (
      select 1 from public.properties p
      where p.id = unanswered_questions.property_id
        and p.owner_id = (select auth.uid ())
    )
  );

create policy unanswered_questions_owner_update on public.unanswered_questions
  for update to authenticated
  using (
    exists (
      select 1 from public.properties p
      where p.id = unanswered_questions.property_id
        and p.owner_id = (select auth.uid ())
    )
  )
  with check (
    exists (
      select 1 from public.properties p
      where p.id = unanswered_questions.property_id
        and p.owner_id = (select auth.uid ())
    )
  );

-- messages: read is owner-scoped; hosts may append with role = 'host' only.
create policy messages_owner_select on public.messages
  for select to authenticated
  using (
    exists (
      select 1 from public.properties p
      where p.id = messages.property_id
        and p.owner_id = (select auth.uid ())
    )
  );

create policy messages_host_insert on public.messages
  for insert to authenticated
  with check (
    role = 'host'
    and exists (
      select 1 from public.properties p
      where p.id = messages.property_id
        and p.owner_id = (select auth.uid ())
    )
  );

-- Read-only tables for admins; writes happen via the service role.
create policy knowledge_chunks_owner_select on public.knowledge_chunks
  for select to authenticated
  using (
    exists (
      select 1 from public.properties p
      where p.id = knowledge_chunks.property_id
        and p.owner_id = (select auth.uid ())
    )
  );

create policy ai_usage_owner_select on public.ai_usage
  for select to authenticated
  using (
    exists (
      select 1 from public.properties p
      where p.id = ai_usage.property_id
        and p.owner_id = (select auth.uid ())
    )
  );

create policy feedback_owner_select on public.feedback
  for select to authenticated
  using (
    exists (
      select 1 from public.properties p
      where p.id = feedback.property_id
        and p.owner_id = (select auth.uid ())
    )
  );

-- notifications: visible only to the receiving admin.
create policy notifications_admin_select on public.notifications
  for select to authenticated
  using (admin_id = (select auth.uid ()));
