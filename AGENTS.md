# AGENTS.md

## Project

Guest Onboarding: a mobile-first, multi-property guest guide with an AI assistant. The source of truth is `docs/final-brp.md`.

## Stack decisions

- Next.js (App Router, TypeScript, Tailwind, shadcn/ui, next-intl, PWA) on Vercel
- Supabase: Postgres + RLS, Auth (admins only), Storage, pgvector, Realtime, Vault
- Inngest (background jobs), OpenAI (chat, embeddings, vision, web_search), Mux (video), Twilio (WhatsApp/SMS), Upstash (rate limiting), Sentry

## Conventions

- Domain modules live under `/modules/<domain>/` (schema.ts, repo.ts, service.ts, actions.ts, ui/).
- Guests never access the DB directly. Guest routes validate the stay-session cookie server-side.
- Every property-scoped table has RLS keyed on `properties.owner_id = auth.uid()`.

## UI rules (Next.js 16, cacheComponents)

- Never call `redirect()`/`notFound()` in a layout before it renders `{children}`. Dev instant validation fails ("Could not validate `instant` … prevented from rendering"). Do auth and access redirects in `proxy.ts` before render. Page-level checks (`requireAdmin`, `requireGuestSession`, `notFound()`) belong inside the page's own `<Suspense>` boundary. Layout-level checks are a backstop only and must never be the path a normal flow hits.
- Request-time reads (`cookies()`, `headers()`, `connection()`, session helpers) go in a component inside `<Suspense>`, never at a layout's top level.
- Client forms whose `action`/`onSubmit` is a client function must disable submit until hydration: `disabled={pending || !hydrated}` with `useHydrated()` from `lib/use-hydrated.ts`. Otherwise an early tap submits natively as GET and wipes the input.
- e2e: wait for the submit button `toBeEnabled()` before filling or clicking. Never type into a form before hydration.
- CI fails if the e2e dev server logs an instant-validation error (`scripts/e2e-web-server.mjs` + `tests/e2e/global-teardown.ts`). Fix the cause; don't silence it with `instant = false` or `validationLevel`.

## Commands

Requires Node 24 (`.nvmrc`) and pnpm via corepack (`corepack prepare pnpm@10.34.9 --activate` or `npm i -g pnpm`).
Copy `.env.example` to `.env.local` and fill in the required values, or set `SKIP_ENV_VALIDATION=1` to build without them.
Local env values, Upstash/Vercel variable-name mapping and Vercel settings (Node 24.x) are documented in `README.md` ("Local environment", "Deploying to Vercel").

- install: `pnpm install`
- dev: `pnpm dev`
- build: `pnpm build`
- lint/typecheck: `pnpm lint && pnpm typecheck`
- format check: `pnpm format:check` (fix with `pnpm format`)
- line endings: LF everywhere, enforced by `.gitattributes` (independent of `core.autocrlf`)
- tests: `pnpm test` (Vitest), `pnpm test:e2e` (Playwright), `pnpm db:test` (pgTAP)
- local DB (requires Docker Desktop): `pnpm db:start`, `pnpm db:stop`, `pnpm db:reset`,
  `pnpm db:types` (regenerates `lib/supabase/database.types.ts`; commit the result)

## Workflow

- Backlog: GitHub issues in `avelarder/guestor`, grouped by milestones M0–M5.
- Run `/analyze-design <issue>` to refine an issue with the user. It adds `ready_for_implementation`
  once the issue meets the Definition of Ready.
- Run `/start-implementation <issue>` to implement an issue. It only proceeds when the issue
  has the `ready_for_implementation` label; otherwise the issue needs analysis/design first.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
