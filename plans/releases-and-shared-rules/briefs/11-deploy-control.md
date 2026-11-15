# Phase 11: deploy control

**Owner:** orchestrator, with an Argon high worker for the code part. **Starts only when** the other agent's deploys are
finished and the user says go. Decisions: D04, D15.

## Code (worker, monorepo `feat/releases-and-shared-rules`)

1. `scripts/vercel-ignore-build.mjs`: when `VERCEL_ENV === 'production'`, deploy only if `VERCEL_GIT_COMMIT_REF`
   starts with `release/`; otherwise skip (exit 0) with the log line "Production builds only come from release branches
   (eight76 deploy)." Preview behaviour unchanged. Add tests for both paths in the existing test style for scripts (or
   a new `scripts/vercel-ignore-build.test.mjs` run by `node --test`).
2. Community `vercel.ts` / API build: split `build:api:deployment` so the Vercel build does not run migrations; add
   `pnpm db:migrate:deploy` as a documented release step in `docs/deployment/netlify.md` and the deploy skill. The
   orchestrator reviews this line by line.
3. `ReleaseUnit.deployConfig` values for every pilot unit (Invoice, Console, Core API, Billing API, Projects web/API):
   a JSON file `plans/releases-and-shared-rules/verification/deploy-config.json` with site ids **as env var names**
   (never ids or tokens in the repository) and the exact commands from `docs/deployment/netlify.md`.

## Provider settings (orchestrator, with the user present)

- Vercel (when the team resumes): for each project set Production Branch to `release/<app>`; create the branches at the
  current production commit. Record each change in the report.
- Netlify: no repository connected (unchanged). Confirm no site has "auto publishing" from a repository.

## Done when

A push to `main` touching `packages/core` produces previews only (Vercel) and nothing on Netlify; a `release/console`
fast-forward produces Console production only (scenario C, recorded in Phase 12).
