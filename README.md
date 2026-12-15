# guestor

This application allows a host to set up an onboarding experience for short-term rental guests.

## Product blueprint

- [Guest Onboarding — Final Blueprint (final-brp)](/docs/final-brp.md)

## Database

Local development uses the Supabase CLI (pinned devDependency) and requires
**Docker Desktop** — the local stack runs in containers.

```bash
pnpm db:start
```

On first start this pulls the Supabase images and prints the local credentials.
Copy the API URL, `anon` key and `service_role` key into `.env.local`
(`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`).

Apply the migrations and `supabase/seed.sql` from zero with:

```bash
pnpm db:reset
```

The seed creates a demo admin you can sign in with locally:
`admin@example.test` / `password`, plus a demo property (`demo-casa-7k2m`).

Regenerate the TypeScript types after changing the schema and commit the
result:

```bash
pnpm db:types
```

Run the pgTAP database tests (RLS, tenant isolation, constraints) with:

```bash
pnpm db:test
```

RLS is enabled on every `public` table, keyed on `properties.owner_id`. The
`authenticated` role gets least-privilege grants per the matrix in issue #4;
`anon` gets nothing — guests only ever reach the DB through server code using
the service role.

To create a hosted project: create it at
[supabase.com/dashboard](https://supabase.com/dashboard), then
`pnpm exec supabase login` and
`pnpm exec supabase link --project-ref <ref>`. Migrations are pushed to the
hosted project by the `migrate` job of the `db` CI workflow (pushes to `main`
only, after the pgTAP tests pass, without seed data; skipped until
`SUPABASE_MIGRATE_ENABLED` is `true`) — do not push manually.

Stop the local stack with `pnpm db:stop`.

## Local environment

Copy `.env.example` to `.env.local`. `next.config.ts` validates the
environment at startup (`lib/env.ts`), so these are required:

| Variable                        | Local value                                                                                                           |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_APP_URL`           | `http://localhost:3000` (matches `auth.site_url` in `supabase/config.toml`)                                           |
| `NEXT_PUBLIC_SUPABASE_URL`      | `http://127.0.0.1:54321`                                                                                              |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `anon` key from `pnpm exec supabase status -o env`                                                                    |
| `SUPABASE_SERVICE_ROLE_KEY`     | `service_role` key from `pnpm exec supabase status -o env`                                                            |
| `GUEST_SESSION_SECRET`          | random, at least 32 characters, e.g. `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"` |
| `STAY_CODE_PEPPER`              | random (same command, different value)                                                                                |
| `UPSTASH_REDIS_REST_URL`        | REST URL of a free Upstash Redis database (there is no local emulator)                                                |
| `UPSTASH_REDIS_REST_TOKEN`      | REST token of that database                                                                                           |

Placeholder Upstash values pass validation, but rate-limited routes fail at
runtime. All other variables are optional for now.

**Background jobs (Inngest):** media processing runs on Inngest functions
served at `/api/inngest`. Locally, set `INNGEST_DEV=1` in `.env.local` so the
SDK talks to the dev server instead of Inngest Cloud, then run
`pnpm inngest:dev` (wraps `pnpm dlx inngest-cli@1.53.0 dev -u http://localhost:3000/api/inngest`)
alongside `pnpm dev`. The dev UI opens at `http://localhost:8288`. Without the
dev server, `media.uploaded` sends fail fast and are logged as warnings —
uploads still succeed. In production set `INNGEST_EVENT_KEY` and
`INNGEST_SIGNING_KEY` instead; `INNGEST_DEV` must stay unset.

**Media pipeline (optional, local):** AI captions need `OPENAI_API_KEY`
(`OPENAI_VISION_MODEL` overrides `OPENAI_CHAT_MODEL`, default `gpt-5-mini`).
Without a key, processed media still reaches `needs_review` with empty AI
fields. Video processing needs `MUX_TOKEN_ID`/`MUX_TOKEN_SECRET` and finishes
via the Mux webhook `POST /api/webhooks/mux` (verified with
`MUX_WEBHOOK_SECRET`). To test the webhook locally, expose the app through a
tunnel (e.g. `ngrok http 3000`) and point a Mux webhook at
`https://<tunnel>/api/webhooks/mux`, or replay a signed request with
`t=<ts>,v1=<hmac-sha256>` in the `Mux-Signature` header.

Open the app on the same host as `NEXT_PUBLIC_APP_URL` (`localhost`, not
`127.0.0.1`) and open the email sign-in link (local inbox
`http://127.0.0.1:54324`) in the same browser — sign-in cookies are stored
per host, so mixing `localhost` and `127.0.0.1` loses the session.

**Google sign-in (optional, local):** the local Supabase stack enables the
Google provider in `supabase/config.toml` but ships without credentials.
To test it, create an OAuth 2.0 client (Web application) in Google Cloud
Console, add `http://127.0.0.1:54321/auth/v1/callback` as an authorized
redirect URI, set `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` and
`SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET` in your shell or `.env.local`, then
restart the stack (`pnpm db:stop && pnpm db:start`). The app's own callback
(`http://localhost:3000/admin/auth/callback`) is already in
`additional_redirect_urls`. Email magic-link sign-in works without any of
this — open the link Mailpit captured at `http://127.0.0.1:54324`.

Local stack URLs: API `127.0.0.1:54321`, Postgres `127.0.0.1:54322`,
Studio `http://127.0.0.1:54323`, email inbox `http://127.0.0.1:54324`.

## Deploying to Vercel

1. Import `avelarder/guestor` at vercel.com/new and connect the repository
   through the Vercel Git integration. Next.js and pnpm are detected
   automatically; keep the default build/install commands. Every pull request
   then gets a preview deployment URL automatically — there is no deploy
   workflow in this repo and no `VERCEL_TOKEN` to manage.
2. Settings → Build and Deployment → Node.js Version: **24.x**. Optionally set
   `ENABLE_EXPERIMENTAL_COREPACK=1` so the pinned `packageManager` pnpm version
   is used.
3. Set environment variables **before** the first deploy, or the build fails
   (`lib/env.ts` runs full validation — do not set `SKIP_ENV_VALIDATION` on
   Vercel):
   - Use **one hosted Supabase project** for both the Production and Preview
     environments. Set every variable from the table above with hosted values
     (`NEXT_PUBLIC_APP_URL=https://<project>.vercel.app` for Production).
     `GUEST_SESSION_SECRET` and `STAY_CODE_PEPPER` must be distinct per
     environment — generate separate random values for Production and Preview.
   - The Vercel Upstash integration may inject `KV_REST_API_URL` /
     `KV_REST_API_TOKEN`; the app reads `UPSTASH_REDIS_REST_URL` /
     `UPSTASH_REDIS_REST_TOKEN`, so add those with the same values. Verify the
     Supabase integration's variable names too.
   - In Supabase → Authentication → URL Configuration, set the Site URL to the
     Vercel URL and add the preview pattern
     (`https://*-<team>.vercel.app/**`) to the redirect URLs.
   - In Supabase → Authentication → Providers → Google, enable the provider
     with a Google Cloud OAuth client (Web application) whose authorized
     redirect URI is `https://<project-ref>.supabase.co/auth/v1/callback`,
     and add `<app>/admin/auth/callback` (Production URL and the preview
     pattern) to the redirect URLs in URL Configuration.
   - Sentry: set `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_AUTH_TOKEN`,
     `SENTRY_ORG` and `SENTRY_PROJECT` on both Production and Preview
     (`SENTRY_AUTH_TOKEN` enables source-map upload at build time; without it
     the build still works and simply skips uploading). Set
     `NEXT_PUBLIC_SENTRY_DEBUG=1` on Preview only — it enables the test
     triggers `GET /api/debug/sentry` (server error) and `/debug/sentry`
     (client error button), which are 404 everywhere else. Sent events carry
     `environment: preview` on previews.
4. Redeploy after changing `NEXT_PUBLIC_*` variables; they are inlined at build
   time.

## CI

GitHub Actions runs two workflows:

- `ci` (`.github/workflows/ci.yml`) on every pull request and push to `main`:
  jobs `lint` (`pnpm lint`, `pnpm typecheck`, `pnpm format:check`), `unit`
  (`pnpm test`) and `e2e` (`pnpm test:e2e` on the mobile Playwright projects;
  the HTML report is uploaded as an artifact on failure).
- `db` (`.github/workflows/db.yml`) on the same events: job `pgtap` runs the
  pgTAP database tests against a local Supabase stack. On pushes to `main`
  only, job `migrate` then links the hosted Supabase project and runs
  `supabase db push` (no seed data) after `pgtap` passes.

For branch protection, mark these status checks as required exactly as GitHub
displays them: `lint`, `unit`, `e2e`, `pgtap`. `migrate` is not a required
check — it does not run on pull requests.

The `migrate` job targets the GitHub `production` **environment**, where the
owner must create these secrets: `SUPABASE_ACCESS_TOKEN` (personal access
token), `SUPABASE_DB_PASSWORD` (hosted project database password) and
`SUPABASE_PROJECT_REF`. The job is skipped until the repository variable
`SUPABASE_MIGRATE_ENABLED` is set to `true` (Settings → Secrets and variables
→ Actions → Variables); set it once the secrets exist. Branch protection
itself is enabled by the owner in the repository settings.
