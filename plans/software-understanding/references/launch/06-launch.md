# Launch note for Phase 6

Read `plan.md` (sections 5 and 6), `decisions/` (accepted; do not reopen), `briefs/00-shared-rules.md`, then do all of `briefs/06-module-pages.md` in this folder. Read `reports/fix-01-03-report.md` item 2 for the access function to reuse (`apps/api/src/modules/software/project-access.ts`). Do not read `research/` or other `references/`. Work in `/root/projects/876-projects`, branch `feature/software-understanding`. Another read-only reviewer may be running; never change Git state.

- DATABASE SAFETY: `apps/api/.env` points at a real remote database. In every shell, before anything else: `export PROJECTS_DATABASE_URL=postgresql://postgres:localtest@127.0.0.1:55444/projects_test PROJECTS_DIRECT_DATABASE_URL=postgresql://postgres:localtest@127.0.0.1:55444/projects_test`. Never unset them, never use `.env` values, never connect to a host other than 127.0.0.1. Never `migrate dev`, `db push` or `reset`; never stop or remove a container. Phase 6 should need no schema change; if one is unavoidable, write the migration by hand and say why in the report.
- The `*-db` suites need `127.0.0.1:55438`; use only the databases their config names.
- Do not commit, push, deploy or touch `/root/projects/876`. Make no MCP calls.
- Item 0 (catalog discovery): deterministic, no model calls; never overwrite a person's wording; a removed source marks the entity missing.
- Web pages follow `.agents/rules/frontend/index.md`; read the version-local Next.js guide under `node_modules/next/dist/docs/` before routing changes. Reuse `src/features/docs/` reader parts.
- Every route test includes a second organization and a private project the caller is not a member of.
- Checks: the software, docs and knowledge API folders and database suites, the web tests you touch, MCP and SDK suites if touched, one at a time with `--maxWorkers=1` and `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID`. Typechecks with `NODE_OPTIONS=--max-old-space-size=3072`; `apps/api` has about 245 older errors (PROJ-162): add none. Never delete, skip or loosen a test. Only one heavy check at a time (the host has 7 GB).
- Browser checks: if no browser is available, say not run.
- Write `plans/software-understanding/reports/06-module-pages-report.md`: each Brief item done or not done, files changed, exact commands and results, what you searched before adding code.
