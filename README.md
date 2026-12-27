# RentalTool

P2P tool/equipment rental marketplace, launching in the Greater Toronto Area (Canada). See [PROJECT_BRIEF.md](./PROJECT_BRIEF.md) for the business context and [MILESTONES.md](./MILESTONES.md) for delivery status.

## Stack

- **Web**: [apps/web](./apps/web) — Next.js, deployed to Vercel
- **Backend/DB/Auth**: [Supabase](./supabase) — Postgres, auth, storage
- **Mobile**: React Native (Expo) — added in M8

## Getting started

```bash
npm install
cp .env.example apps/web/.env.local   # fill in Supabase project values (apps/web reads .env.local from its own directory, not the repo root)
npm run dev                           # starts apps/web on http://localhost:3000
```

### Supabase (local)

Requires [Docker](https://www.docker.com/) and the Supabase CLI (`brew install supabase/tap/supabase`).

```bash
supabase start                # spins up local Postgres/Auth/Storage
supabase db reset             # applies supabase/migrations/*.sql
```

Schema changes go in `supabase/migrations/` as new timestamped SQL files — do not edit past migrations.

## Error monitoring (Sentry)

`apps/web` is wired for [Sentry](https://sentry.io) error monitoring (`@sentry/nextjs`), but it's **inert until a DSN is configured** — with no DSN set, `Sentry.init()` is a no-op (nothing sent, nothing logged), so this never blocks local dev or breaks the build.

To turn it on in production:

1. Create a free account at https://sentry.io (no paid plan needed for this app's traffic level).
2. Create a new project, platform = Next.js.
3. Go to that project's Settings → Client Keys (DSN) and copy the DSN.
4. In Vercel → the `rental-tool-web` project → Settings → Environment Variables, add:
   - `NEXT_PUBLIC_SENTRY_DSN` = the DSN you copied — set it for both **Production** and **Preview**.
5. Redeploy (or just wait for the next push to `main` — CD redeploys automatically).

That's all that's required for error reporting to work. Optional, build-time-only extra (readable/un-minified stack traces in the Sentry UI instead of minified ones) also needs, from the same Sentry project's settings:

- `SENTRY_ORG` — your org slug (Settings → General)
- `SENTRY_PROJECT` — the project slug (Settings → Projects)
- `SENTRY_AUTH_TOKEN` — an auth token with `project:releases` + `org:read` scopes (Settings → Auth Tokens)

Set those as Vercel env vars too (never commit `SENTRY_AUTH_TOKEN` to a `.env` file). See `.env.example` for all of the above with inline comments.

## Monorepo layout

```
apps/
  web/          Next.js app
supabase/
  migrations/   SQL schema history
.github/
  workflows/    CI
```
