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

To create a hosted project later: create it at
[supabase.com/dashboard](https://supabase.com/dashboard), then
`pnpm exec supabase login` and
`pnpm exec supabase link --project-ref <ref>`. Migrations are pushed by CI in
#5, not manually.

Stop the local stack with `pnpm db:stop`.

## Local environment

Copy `.env.example` to `.env.local`. `next.config.ts` validates the
environment at startup (`lib/env.ts`), so these are required:

| Variable                        | Local value                                                                                   |
| ------------------------------- | --------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_APP_URL`           | `http://127.0.0.1:3000` (matches `auth.site_url` in `supabase/config.toml`)                   |
| `NEXT_PUBLIC_SUPABASE_URL`      | `http://127.0.0.1:54321`                                                                      |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `anon` key from `pnpm exec supabase status -o env`                                            |
| `SUPABASE_SERVICE_ROLE_KEY`     | `service_role` key from `pnpm exec supabase status -o env`                                    |
| `GUEST_SESSION_SECRET`          | random, e.g. `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"` |
| `STAY_CODE_PEPPER`              | random (same command, different value)                                                        |
| `UPSTASH_REDIS_REST_URL`        | REST URL of a free Upstash Redis database (there is no local emulator)                        |
| `UPSTASH_REDIS_REST_TOKEN`      | REST token of that database                                                                   |

Placeholder Upstash values pass validation, but rate-limited routes fail at
runtime. All other variables are optional for now.

Local stack URLs: API `127.0.0.1:54321`, Postgres `127.0.0.1:54322`,
Studio `http://127.0.0.1:54323`, email inbox `http://127.0.0.1:54324`.

## Deploying to Vercel

1. Import `avelarder/guestor` at vercel.com/new. Next.js and pnpm are detected
   automatically; keep the default build/install commands.
2. Settings → Build and Deployment → Node.js Version: **24.x**. Optionally set
   `ENABLE_EXPERIMENTAL_COREPACK=1` so the pinned `packageManager` pnpm version
   is used.
3. Set environment variables **before** the first deploy, or the build fails:
   - Until #4 (RLS) and #5 (CI) land, deploy as a shell with
     `SKIP_ENV_VALIDATION=1` (data-backed features will not work).
   - With real services, set every variable from the table above with hosted
     values (`NEXT_PUBLIC_APP_URL=https://<project>.vercel.app`, distinct
     secrets per environment). The Vercel Upstash integration may inject
     `KV_REST_API_URL` / `KV_REST_API_TOKEN`; the app reads
     `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`, so add those with
     the same values. Verify the Supabase integration's variable names too.
   - In Supabase → Authentication → URL Configuration, set the Site URL to the
     Vercel URL and add the preview pattern
     (`https://*-<team>.vercel.app/**`) to the redirect URLs.
4. Redeploy after changing `NEXT_PUBLIC_*` variables; they are inlined at build
   time.
