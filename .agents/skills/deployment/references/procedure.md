# Projects deployment and CI signals

Read before deploying, applying migrations, judging release readiness, or
interpreting deployment checks. This procedure does not authorize deployment.

## Current ownership and readiness

Netlify is the current deployment target while Vercel is paused; see
[docs/deployment/netlify.md](../../../../docs/deployment/netlify.md). Cloudflare
is for DNS and development Tunnels.
Retired Workers/OpenNext checks are not deployment signals.
[FREEZE.md](../../../../docs/history/FREEZE.md) records that existing hosted revisions may
remain online, automation was disabled at extraction, and live infrastructure
was not verified. Reactivation authorizes feature development; it does not
establish restored production wiring or an applied migration state.

Deploy only the affected Projects targets: `.`,
`src/server`, and `mcp` when its hosting is verified.
Core identity, Billing, Time, and Storage services are owned upstream. Do not
deploy another service as a side effect of a Projects change.

## Preflight

1. Follow current user authorization, branch protection, and required CI.
   Inspect actual results and distinguish branch regressions from base failures.
2. Verify the intended source commit, Vercel team/project IDs, configured Root
   Directory, domains, credentials, database provider, backups, and migration status.
   Do not reuse a monorepo project ID or assume a root `.vercel` link is correct.
3. Compare every variable read by the app with its `.env.example`, local
   environment, and intended Vercel environment without printing secret values.
   This repo has no `check:env` command; inspect explicitly.
4. Verify typed shared clients against live upstream contracts. A passing local
   test does not prove Core has deployed Teams membership/entitlement endpoints.
   See [Teams contract](../../../../docs/projects/teams-core-contract.md).
5. Verify `src/server`'s `API_876_SECRET_KEY` belongs to that service,
   has the intended environment and organization boundary, and includes:
   - `billing.platform.manage`
   - `work.platform.manage`
   - `core.organizations.read`
   - `core.modules.read`
   - `core.features.read` — required for Teams feature flags.
     Grant only necessary scopes. Keep the key server-only; do not borrow another
     app's key or restore removed internal-key variables.

## Invocation and migrations

For Vercel projects configured with an app Root Directory, invoke from the
repository root and select the verified project explicitly:

```bash
VERCEL_ORG_ID=<verified-team-id> \
VERCEL_PROJECT_ID=<verified-project-id> \
  pnpm dlx vercel deploy --prod --yes
```

Running from the app directory can double the configured Root Directory.
Running from root without an explicit project can deploy the wrong linked app.
Inspect the printed project name before continuing; exit code zero alone is
not deployment evidence.

For schema changes, inspect `prisma/` and the package's
migration commands. Verify production migration status against the intended
database before shipping code that needs new columns. Run `pnpm db:migrate:deploy`
(and `pnpm db:seed:deployment` when catalog or guidance seeds changed) as an
explicit release step before deploying the API; Vercel builds run `pnpm build:api`
and do not run migrations or seeds. Apply migrations only within authorized scope,
with verified backup/recovery arrangements. Never assume development and
production share a database.

## Verification

Use `pnpm dlx vercel inspect <deployment-url>` and verify Ready status, the
target project/environment, and intended source commit. Smoke-test affected
routes and permission failures, including Teams flags if changed. Check that
missing credentials or failed upstream reads produce explicit errors rather
than plausible empty states.

Record local verification, required CI, deployment URL/commit, migration
evidence, and any unresolved prerequisites in the release/PR report.
