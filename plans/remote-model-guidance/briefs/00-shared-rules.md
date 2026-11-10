# Shared rules (read first, every phase)

1. Read `AGENTS.md`, then `plans/remote-model-guidance/plan.md` §§2-4, then your brief. Open rule indexes only as needed (`.agents/rules/api/index.md`, `.agents/rules/code/index.md`, `.agents/rules/frontend/index.md` for Console-style UI).
2. **Reuse, do not rebuild.** No new table, service, editor, catalog or preference system. Search for the existing owner first.
3. pnpm only. No new dependency. No compatibility shims or "V2" naming.
4. Never edit existing Prisma migrations. Any schema change is one additive new migration (expected: none).
5. Business rules and authorization live in `apps/api`; MCP, Next.js and Console are adapters. Contracts live in `sdk/src`. Console presentation logic never enters this repo (D7).
6. UI visibility is not authorization: enforce operator permission at the API.
7. Scope: edit only files your brief lists plus adjacent tests/docs. Record anything else under "Out-of-scope edits".
8. Prettier/eslint only on changed files. Never run a formatter over a directory.
9. Host limits: never run `tsc --noEmit` for web root, `apps/api` or `sdk` (OOM). Allowed: MCP/CLI typechecks one at a time with `NODE_OPTIONS=--max-old-space-size=2400`. State "types not checked on this host" otherwise and re-read for null/BigInt/await errors. No `next build`.
10. Tests: run only touched files, e.g. `pnpm --filter @876/projects-api exec vitest run <path>`, `pnpm --filter @876/projects exec vitest run <path>`, MCP `@876/projects-mcp`. DB tests only against the loopback container `876-projects-issues-test-postgres` (127.0.0.1:55438), `pnpm test:api:delivery-db`; if not running, record "could not run here".
11. Report (`reports/NN-<slug>-report.md`): files changed, every check as exact command + result + **observed / not run / could not run here**. Never claim an unobserved check. Do not commit, push or deploy unless told.
12. Tests must not derive expectations from the constant under test; cover success and failure paths.
13. Do not weaken a failing assertion or swap a failing call for an optional one to pass tests.
14. Stop after your phase. Do not start the next one.
