# Motivate Me

A calm, privacy-first daily habit app: one daily boost, tiny five-minute steps, forgiving streaks, friendly challenges, an anonymous cheer wall, and optional 1:1 accountability buddies.

## Running locally

The app runs in two modes:

- **Local mode (default):** Leave `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` unset. Everything stays in `localStorage` (`motivate-me:v1`) and no network calls are made.
- **Supabase mode:** Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env.local` (gitignored). Sign-in uses Google OAuth (or admin email link). Never commit secrets or `.env.local`.

```bash
npm install
npm run dev
```

## Scripts and checks

```bash
npm run lint           # oxlint
npm run typecheck      # tsc -b (app, node, e2e)
npm run test:coverage  # Vitest unit/page/function tests with coverage floors
npm run test:e2e       # Playwright browser tests + WCAG 2.0/2.1 A/AA axe scans
npm run test:sql       # SQL RLS, grants, and rule tests (rolled-back transactions)
npm run seed:generate  # Regenerate supabase/seed.sql from src/data/*
npm run build          # Production bundle
```

## Architecture

- `src/domain/`: pure business rules (actions, streaks, boosts, history, recap, repeat schedules, moderation, goal targets).
- `src/data/`: storage-agnostic `Repo` interface with `localRepo.ts` (localStorage) and `supabaseRepo.ts` (Postgres + RLS, paged past 1,000 rows), plus owner-only `owner.ts`.
- `src/pages/` & `src/components/`: React 19 + Tailwind 4 UI (`Today`, `Goals`, `Challenges`, `Recap`, `Wall`, `Favorites`, `Profile`, `Feedback`, `Privacy`, and owner-only `Admin`).
- `supabase/migrations/`: Postgres schema, row-level security policies, column grants, and `security definer` functions.
- `supabase/functions/`: Deno Edge Functions (`owner-admin`, `goal-ideas`, `step-ideas`).
- `supabase/tests/`: transactional SQL verification scripts run in CI and against remote databases in rolled-back transactions.
- `e2e/`: Playwright tests covering local-mode user flows, accessibility scans, keyboard navigation, and the signed-out gate.

## Deployment

- **Database migrations:** `npx supabase db push --remote --dry-run` followed by `npx supabase db push --remote`.
- **Edge Functions:** `npx supabase functions deploy <name>`.
- **Web app:** Hosted on Vercel (`npx vercel deploy --prod`), with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` configured in Vercel environment settings.
