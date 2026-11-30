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

> RLS is not enabled until issue #4 lands, so the tables are reachable with the
> anon key. Do **not** push these migrations to a hosted Supabase project
> before #4 (RLS) and #5 (CI) are done.

To create a hosted project later: create it at
[supabase.com/dashboard](https://supabase.com/dashboard), then
`pnpm exec supabase login` and
`pnpm exec supabase link --project-ref <ref>`. Migrations are pushed by CI in
#5, not manually.

Stop the local stack with `pnpm db:stop`.
