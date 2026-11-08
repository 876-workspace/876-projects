# Netlify production

Production runs on Netlify while the Vercel team is paused (fair-use limits, until
about 2026-11-29). Deploys use the CLI from a developer machine; no repository is
connected for automatic builds.

| Target      | Site               | Deployed from      | Command                                                                                         |
| ----------- | ------------------ | ------------------ | ------------------------------------------------------------------------------------------------ |
| Web app     | `876-projects`     | repository root    | `netlify deploy --build --filter @876/projects-app --site <id>`                                  |
| Projects API | `876-projects-api` | `deploy/netlify/api` | `pnpm build:api`, then `netlify deploy --no-build --dir public --functions functions --site <id>` |

Add `--prod` only after checking the draft. Each production deploy costs 15 of the
plan's 300 monthly credits; draft deploys cost none.

- `NEXT_PUBLIC_*` values are built in, so changing one means a new web build.
- Run the CLI with `CI=1 ... </dev/null`, and discard `netlify env:import` output: it
  prints values.
- `DEPLOY_ENVIRONMENT=production` marks production outside Vercel, so services
  accept `876_sk_live_*` keys.
- The API runs as a modern function (`deploy/netlify/express-function.mjs`) because
  Lambda compatibility mode caps environment variables at 4 KB.
- Scheduled jobs live in `deploy/netlify/api/functions/cron-*.mts` and call the same
  `/internal/*` routes with `CRON_SECRET`.
- Migrations and seeds run with `pnpm build:api:deployment` against the production
  database URLs; back up first.
- DNS for `*.87six.dev` is on Cloudflare, as DNS-only CNAMEs to `<site>.netlify.app`.

## Provider selectors

Projects Community defaults every provider selector to `local` when unset, so a
hosted site that omits one silently runs local providers. Set these explicitly
on both the web site and the API site (full list in
`deploy/876-hosted.env.example`): `IDENTITY_PROVIDER`, `ENTITLEMENTS_PROVIDER`,
`FLAGS_PROVIDER`, `STORAGE_PROVIDER`, `BILLING_PROVIDER`, `WORK_PROVIDER` and
`TIME_PROVIDER`, each `876`. Production values are set by the orchestrator, not
by workers.
