# Projects deployment and CI signals

Read before deploying, applying migrations, judging release readiness, or
interpreting deployment checks. This procedure does not authorize deployment.

## Current ownership and readiness

Vercel is the deployment target for every Projects app. Cloudflare is for DNS
and development Tunnels.
Retired Workers/OpenNext checks are not deployment signals.
[FREEZE.md](../../../../docs/history/FREEZE.md) records that existing hosted revisions may
remain online, automation was disabled at extraction, and live infrastructure
was not verified. Reactivation authorizes feature development; it does not
establish restored production wiring or an applied migration state.

Deploy only the affected Projects targets: `.`,
`apps/api`, and `mcp` when its hosting is verified.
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
4. Verify typed shared clients against live upstream contracts. A passing local
   test does not prove Core has deployed Teams membership/entitlement endpoints.
   See [Teams contract](../../../../docs/projects/teams-core-contract.md).
5. Verify `apps/api`'s `API_876_SECRET_KEY` belongs to that service,
   has the intended environment and organization boundary, and includes:
   - `billing.platform.manage`
   - `work.platform.manage`
   - `core.organizations.read`
   - `core.modules.read`
   - `core.features.read` — required for Teams feature flags.
     Grant only necessary scopes. Keep the key server-only; do not borrow another
     app's key or restore removed internal-key variables.

## Invocation and migrations

Deploy release units with `eight76 deploy`; it runs the Vercel deployment and
records it (see `.agents/rules/releases.md`).

The Vercel account is on the free (Hobby) plan, which refuses a deployment whose
git commits have authors outside the account. Always deploy without git
metadata: deploy from an export of the commit (`git archive <sha> | tar -x -C
<dir>`, then deploy from `<dir>`), never from a checkout with `.git`. Record the
deployed commit SHA yourself, because Vercel will not show one.

For schema changes, inspect `apps/api/prisma/` and the package's
migration commands. Verify production migration status against the intended
database before shipping code that needs new columns. Run `pnpm db:migrate:deploy`
(and `pnpm db:seed:deployment` when catalog or guidance seeds changed) as an
explicit release step before deploying the API; builds
do not run migrations or seeds. Apply migrations only within authorized scope,
with verified backup/recovery arrangements. Never assume development and
production share a database.

## Verification

Smoke-test affected routes and permission failures, including Teams flags if
changed. Check that missing credentials or failed upstream reads produce explicit
errors rather than plausible empty states.

Record local verification, required CI, deployment URL/commit, migration
evidence, and any unresolved prerequisites in the release/PR report.
