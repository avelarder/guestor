# Guest Onboarding — Final Blueprint (final-brp)

Consolidated from AgentX-plan.md (lean MVP) and AgentY-plan.md (scalable/robust) together with the stakeholder Q&A.

## 1. Vision

A mobile-first web app (PWA) hosted at `my-guest-experience.com/{PROPERTY-ID}`.

It lets short-term guests answer their own questions about a property, such as:
- "When do I take the trash out?"
- "Where is the screwdriver?"
- "How do I restart the router?"

It reduces how often guests need to contact the host.
Many properties are supported, each with its own sections and knowledge.

### Personas

| Persona | Description |
| --- | --- |
| Guest | The booker, or a delegate for a group. All group members can share the stay code. No account is needed. |
| Admin (host) | Owns one or more properties and keeps each one’s knowledge base and media up to date. Cannot see or edit other admins’ properties. Single-admin accounts; free in v1. |

## 2. Confirmed decisions

- **Wi-Fi**: Both methods. (1) A printed, camera-native Wi-Fi QR (`WIFI:T:WPA;S:<ssid>;P:<pass>;;`) placed next to the app QR. (2) An in-app wizard step with a Wi-Fi QR and a copy-password button, shown only after the stay is verified. Browsers cannot join Wi-Fi programmatically.
- **Guest access**: The fixed house QR opens `/{slug}`, where the guest enters a 6-digit stay code. This creates a signed session scoped to that stay, valid until checkout + 12 h. Before the code is entered, only a public teaser is shown.
- **Stays**: Created manually by the admin, or imported by iCal sync (Airbnb / Booking.com / VRBO). A code is generated automatically for each booking.
- **Stack**: Next.js (App Router, TS, Tailwind, shadcn/ui, PWA) + Supabase (Postgres, RLS, Auth, Storage, pgvector, Realtime).
- **Hosting**: Vercel + Supabase.
- **AI**: OpenAI: chat model (configurable through env), text-embedding-3-small, vision for captions, Responses API web_search as a fallback.
- **Media**: Optimize → AI caption/tags → admin review → publish.
- **Escalation**: Admin dashboard + Twilio WhatsApp/SMS alerts.
- **Languages**: Auto multilingual: UI through next-intl (EN, ES, FR, DE, PT, IT); the AI answers in the guest’s language; content is translated lazily and cached.
- **Host chat**: Real-time in-app guest↔host chat (Supabase Realtime), with AI-suggested replies for the host.

## 3. X vs Y vs chosen

| Area | X | Y | Chosen | Why |
| --- | --- | --- | --- | --- |
| Code structure | Flat monolith | Domain modules | Modules (Y) | Costs almost nothing upfront and avoids a later refactor |
| Background jobs | Edge Functions + pg_cron | Inngest | Inngest (Y) | Video, AI and translation chains need retries and long steps |
| Images | Supabase transforms | Same | Supabase transforms | Built in; requires the Pro plan |
| Video | Mux | Mux | Mux | Handles transcoding, thumbnails and HLS |
| Retrieval | Vector only | Hybrid + rerank | Hybrid (Y); reranker in phase 2 | Exact model names (router, appliances) matter |
| Answer format | Free text + citations | Structured + confidence | Structured (Y) | Drives the “Ask host” escalation |
| Rate limiting | None | Upstash | Upstash (Y) | Protects stay codes from brute force |
| Observability | Platform logs | Sentry + Langfuse + OTel | Sentry now, Langfuse phase 2 | Balance between visibility and vendor count |
| RLS testing | Manual | pgTAP | pgTAP (Y) | Tenant isolation is a hard requirement |
| AI evaluation | None | Golden set in CI | Small golden set (Y-lite) | Catches regressions in answer quality |
| Analytics | Unanswered list | Clusters + suggested KB | Unanswered list (M4), suggestions (M5) | Staged rollout |
| Knowledge model | Markdown + schedule | Typed items + templates | Typed items + templates (Y) | Faster admin setup, better answers |

## 4. Guest journey

1. Scan the house QR to open `/{slug}`.
2. The teaser shows the cover photo, the property name, and a language selector (auto-detected from `Accept-Language`).
3. Enter the stay code (6 digits).
4. Valid code: an httpOnly signed cookie is set.
5. Invalid code: a friendly error.
6. After 5 failed attempts: a 15-minute lockout.
7. Optional onboarding wizard (skippable; progress is remembered):
   - Wi-Fi: SSID, a Wi-Fi QR for a second device, a copy-password button, and a reminder about the printed Wi-Fi QR.
   - House rules: acknowledgment.
   - Check-in essentials: keys, heating, checkout time.
8. Landing page:
   - Section grid: inside (kitchen, bathroom, living room…) and outside (parking, laundry, gym, pool…).
   - Sticky “Ask me anything” bar.
   - Quick tiles: Wi-Fi, Trash schedule, Emergency, Checkout.
   - Floating Feedback button on every page.
   - Contact host opens the in-app chat.
9. Section page: knowledge cards, a photo/video gallery, and an “Ask about this room” shortcut that pre-scopes the AI.
10. AMA chat: streamed answers with citations and photos. When the AI can’t help, it offers “Ask the host”, which opens the host chat with the question pre-filled.
11. The session expires at checkout + 12 h, and the page returns to the teaser.

## 5. Admin journey

- Sign in with a Supabase Auth magic link or Google.
- **Properties**
  - Create a property (slug is auto-generated and editable; must be unique and non-guessable, e.g. `casa-sol-7k2m`).
  - Fields: address/geo, timezone, default locale, Wi-Fi SSID and password (encrypted), host phone for alerts.
  - Start from a template pack (apartment / house).
- **Sections**: add, reorder, choose an icon, and mark as inside or outside.
- **Knowledge items**, by type:
  - `instruction`, `schedule`, `item_location`, `appliance`, `contact`, `rule`, `emergency`, `faq`
  - Each item has a visibility setting: `public` or `stay_only`.
- **Media**
  - Drag-and-drop upload to a section.
  - Processing, then AI caption/tags.
  - The admin approves or edits in the review queue.
  - Published to the section gallery and indexed for the AI.
- **Stays**
  - Create manually: dates and an optional guest name/phone. The code is shown once and can be copied or shared through WhatsApp.
  - Or add an iCal URL; synced bookings appear with generated codes.
  - The admin can regenerate a code or revoke a stay.
- **QR kit**: printable PDF (A4 / A6 cards) with the app QR, the Wi-Fi QR, and short instructions.
- **Inbox**
  - Host chats, with an AI-suggested reply ready to edit and send.
  - Feedback.
  - Unanswered questions, each with a “Create knowledge item” action.
- **Notifications**: WhatsApp/SMS on/off per event type; quiet hours.

## 6. Architecture

```text
Guest / Admin mobile browser (PWA, next-intl)
  |
Vercel: Next.js App Router
  ├─ (guest)/[slug]/*  Server Components, stay-session guard (middleware)
  ├─ admin/*           Supabase Auth guard, Server Actions
  ├─ api/ask           streamed RAG (OpenAI)
  ├─ api/stay/verify   code check + Upstash rate limit
  ├─ api/inngest       job endpoint
  └─ api/webhooks/{mux,twilio}
  |
Supabase: Postgres (RLS, pgvector, tsvector, Vault) · Auth · Storage · Realtime
  |
Inngest (jobs) · OpenAI · Mux · Twilio · Upstash · Sentry
```

### Folder layout

```text
/app/(guest)/[slug]
/app/admin
/app/api
/modules/{properties,sections,knowledge,media,stays,ai,messaging,feedback,notifications,i18n}
  schema.ts · repo.ts · service.ts · actions.ts · ui/
/lib/{supabase,auth,crypto,rate-limit,telemetry}
/messages/{en,es,fr,de,pt,it}.json
/supabase/migrations
/supabase/tests (pgTAP)
/tests/{unit,e2e,ai-eval}
```

## 7. Data model

- `admins`: `id` (= `auth.uid`), `name`, `phone`, `whatsapp_opt_in`, `notification_prefs jsonb`
- `properties`: `id`, `owner_id`, `slug` (unique), `name`, `address`, `lat`, `lng`, `city`, `timezone`, `default_locale`, `wifi_ssid`, `wifi_secret_id` (Vault), `cover_media_id`, `checkin_time`, `checkout_time`
- `sections`: `id`, `property_id`, `name`, `icon`, `kind` (inside/outside), `position`
- `knowledge_items`: `id`, `property_id`, `section_id?`, `type`, `title`, `body_md`, `data jsonb` (typed per type), `schedule jsonb` (RRULE-like), `visibility` (public/stay_only), `updated_at`
- `knowledge_chunks`: `id`, `property_id`, `source_type` (item/media), `source_id`, `content`, `tsv tsvector`, `embedding vector(1536)`, `visibility`
- `media_assets`: `id`, `property_id`, `section_id`, `kind` (image/video), `storage_path`, `mux_asset_id`, `mux_playback_id`, `status` (uploaded/processing/needs_review/published/rejected), `ai_caption`, `ai_tags[]`, `caption`, `alt`
- `translations`: `entity_type`, `entity_id`, `locale`, `source_hash`, `content jsonb`, `is_override`
- `stays`: `id`, `property_id`, `code_hash`, `check_in`, `check_out`, `guest_name?`, `guest_phone?`, `source` (manual/ical), `external_uid`, `status` (active/cancelled/expired)
- `ical_feeds`: `id`, `property_id`, `url` (encrypted), `provider`, `last_synced_at`, `last_error`
- `guest_sessions`: `id`, `stay_id`, `created_at`, `expires_at`, `revoked_at`, `locale`, `wizard_state jsonb`
- `conversations`: `id`, `stay_id`, `kind` (ai/host), `status`, `created_at`
- `messages`: `id`, `conversation_id`, `role` (guest/assistant/host), `content`, `citations jsonb`, `media_ids[]`, `confidence`, `suggested_reply`
- `feedback`: `id`, `stay_id`, `section_id?`, `rating 1–5`, `text`, `created_at`
- `unanswered_questions`: `id`, `property_id`, `stay_id`, `question`, `locale`, `resolved_item_id?`
- `notifications`: `id`, `admin_id`, `channel`, `event`, `payload`, `status`, `sent_at`
- `ai_usage`: `property_id`, `month`, `tokens_in`, `tokens_out`, `cost`

### RLS rules

Every property-scoped table allows access only through:

```sql
exists(
  select 1
  from properties p
  where p.id = property_id
    and p.owner_id = auth.uid()
)
```

Guests have no direct DB access. Guest routes use a server-side service client and always filter by the `property_id`/`stay_id` taken from the verified session.

## 8. Security

- Stay codes: 6 random digits, unique among a property’s active stays.
- Stored as an HMAC-SHA256 with a server pepper.
- Rate limited (Upstash) to 5 attempts per 15 min per IP+property.
- Brute-force patterns alert the admin.
- Guest session: a JWT (`jose`, HS256) in an httpOnly, Secure, SameSite=Lax cookie carrying `{property_id, stay_id, session_id, exp}`. The admin can revoke it through `guest_sessions`.
- Secrets: the Wi-Fi password and door codes (stored as `stay_only` items) are kept in Vault/pgsodium. They are decrypted only in server code for valid sessions and never sent in public HTML.
- AI guardrails:
  - Retrieval is filtered by property and visibility.
  - Guest input is treated as untrusted.
  - The model has no write tools.
  - Structured output is validated with zod.
- Uploads: MIME and size validation, EXIF stripped, signed upload URLs.
- Web: CSP, HSTS, CSRF protection on Server Actions (built in), slugs that can’t be guessed.
- Privacy (GDPR): guest personal data (name, phone, chat content) is anonymized 30 days after checkout by an Inngest cron job; there is a privacy notice on the teaser page.

## 9. AI design

### Indexing

- `knowledge.saved` and `media.approved` trigger an Inngest job.
- The job chunks the content (~500 tokens, with title/section prefixes), embeds it, and upserts `knowledge_chunks` with both `tsv` and embedding.

### Answering (`/api/ask`, streamed)

1. Load the session (property, stay, locale). Check the per-property AI budget.
2. Classify the question as `property` / `local` / `general` / `smalltalk` (cheap model call or heuristic).
3. Property questions: hybrid retrieval (vector + full-text, RRF), top 6 chunks, filtered by property and visibility.
4. Generate structured output `{answer, citations[], media_ids[], confidence, needs_host}` in the guest’s locale.
5. Local/general questions, or property questions with low confidence and no property facts: call the Responses API with `web_search`, grounded with the property’s city/geo. The answer is clearly labeled “from the web”.
6. If `confidence < 0.6` or `needs_host`: show the Ask the host CTA. Log to `unanswered_questions` and emit `question.unanswered` (which notifies the admin, subject to their preferences).
7. Persist messages and record `ai_usage`.

### Host-chat assist

- On a guest message, Inngest sends the admin a Twilio WhatsApp alert (SMS fallback).
- It also drafts a `suggested_reply` using the same retrieval.
- The admin edits and sends it from the inbox.

### Media captioning

- The vision model receives the image, or the Mux thumbnail for videos, plus the section context.
- It returns a caption, tags, and the visible items (e.g. “toolbox, screwdriver”).
- The admin reviews this before anything is indexed.

## 10. Multilingual

- UI: `next-intl`. The locale comes from the cookie, then `Accept-Language`, then the property default. A switcher is always visible.
- Content: shown in the source language at first; an Inngest `translation.requested` job translates it and caches it in `translations`.
- Cache key: `(entity, locale, source_hash)`. An edit changes the hash, which forces retranslation.
- Admin overrides are kept.
- AI: always answers in the session locale, whatever the source language.

## 11. Mobile / PWA / UX

- Designed for 360–430 px first and responsive up to desktop (the admin dashboard is usable on mobile).
- Installable manifest. A service worker caches the landing page, sections and media thumbnails for the active stay, giving offline read access (useful while Wi-Fi isn’t set up yet).
- Large touch targets, dark mode, WCAG 2.1 AA, reduced motion support.
- Performance budget: under 150 KB JS on guest routes, AVIF/WebP images, HLS video.

## 12. Notifications (Twilio)

Events:
- host-chat message
- feedback rated 3 or lower
- unanswered question (digest or immediate)
- stay code brute-force alert
- iCal sync error

WhatsApp needs pre-approved templates for business-initiated messages. SMS is the fallback.
Inbound WhatsApp replies from the host (phase 2) through the Twilio webhook, posted back into the chat.

## 13. Testing & quality

- Vitest for services and schemas.
- pgTAP for RLS isolation (admin A cannot read admin B’s data).
- Playwright on iPhone 14 / Pixel 7 viewports:
  - QR → code → wizard → ask → feedback
  - admin setup
- AI eval: a golden Q&A set for 2 demo properties, run nightly. Targets: answer rate ≥ 85%, zero leaks of `stay_only` content to non-session users.
- CI: GitHub Actions running lint, typecheck, unit, pgTAP and e2e (preview deployments on Vercel).

## 14. Roadmap

| Milestone | Scope |
| --- | --- |
| M0 Foundations | Repo, Next.js + Tailwind + shadcn, Supabase project + migrations + RLS + pgTAP, CI, Sentry, next-intl skeleton |
| M1 Core | Admin auth, property/section/knowledge CRUD with templates, guest teaser + stay code + session, landing + section pages, manual stays |
| M2 Media & onboarding | Uploads (Storage + Mux), Inngest captioning, review queue, galleries, Wi-Fi wizard, QR kit PDF |
| M3 AI & languages | Indexing pipeline, hybrid RAG `/api/ask`, web fallback, content translation, AI budget |
| M4 Engagement | Host chat (Realtime) + suggested replies, feedback, unanswered inbox, Twilio WhatsApp/SMS, iCal sync |
| M5 Hardening | PWA offline, analytics + suggested KB entries, GDPR retention job, Langfuse, reranker, load test, accessibility audit |

## 15. Risks & mitigations

| Risk | Mitigation |
| --- | --- |
| Browsers can’t join Wi-Fi automatically | Printed Wi-Fi QR + in-app QR/copy (decided) |
| iCal has no guest contact or name | The admin sends the code through the platform’s message templates; the stay list shows “Code ready to send” |
| WhatsApp template approval delays | Launch with SMS; add WhatsApp once templates are approved |
| OpenAI cost | Per-property monthly budget, small model by default, caching of frequent Q&A |
| Hallucinated property facts | Answers limited to context, citations required, confidence threshold, eval suite |
| Supabase image transforms need the Pro plan | Budget for Pro; fallback is `next/image` on Vercel |
| Shared stay code leaked after the stay | The session expires at checkout + 12 h; the admin can revoke or regenerate the code |
| GDPR | Retention job, privacy notice, minimal guest personal data |

## 16. Requirements traceability

| Requirement | Covered in |
| --- | --- |
| Mobile-first responsive web app | §11 |
| Guests learn small property details (trash, tools, router) | §4, §9, typed knowledge in §5/§7 |
| Many properties, flexible per property | §5 (properties, templates, typed items), §7 |
| URL `my-guest-experience.com/{ID}` | §1, §4 |
| Sections = rooms and outside places | §4, §5, `sections.kind` in §7 |
| QR code entry | §4, QR kit in §5 |
| Optional steps incl. Wi-Fi registration without sharing the password | §2, §4 wizard, §15 |
| Ask-me-anything AI over the KB, otherwise the web | §9 |
| Feedback at any point | §4 (floating button), §7 feedback, §12 |
| Reduce host interaction, but allow a conversation | §9 escalation, host chat §5/§9 |
| Admin manages one or more properties, isolated from others | §1, §7 RLS, §8, §13 pgTAP |
| Admin shares pictures/videos, processed then published | §5 media, §9 captioning, M2 |

## 17. Open questions

None blocking. To revisit before M4/M5:
- Brand name and domain purchase (`my-guest-experience.com`).
- Whether paid tiers or team members (co-hosts, cleaners) come after v1.
