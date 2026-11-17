# Worker rules: Linear compatibility initiative

You implement ONE issue from `docs/projects/linear-compatibility/plan.md`. Read
the plan's sections 2 and 3, your issue (including comments), `AGENTS.md`, and
only the `.agents/rules` rows that match your work. You may make design
decisions inside your issue. Do not stop to ask. Finish the issue; do not stop
after investigating.

## Rules

- Work ONLY in your assigned worktree. **Do not commit, push, open PRs or
  deploy.** Leave all changes uncommitted. The orchestrator reviews the diff and
  commits. Never touch production or any `.env*` production credentials.
- Report on your 876 session: `projects_session update` with a `tasks` plan at the start,
  then at meaningful steps (not as heartbeats). At the end call
  the `execution.report` workflow (status final, result, bodyMarkdown) and
  `projects_session end`. Do not call `projects_session start` and do not create Issues.
- Search for an existing owner before adding anything. Extend existing models,
  services and SDK resources. Vocabulary: Run (not Delivery), `tenantId` (not
  `workspaceId`), Goal stays Project-scoped, Linear Project Milestone maps to Goal.
- Business rules live in `apps/api/src/modules/<module>` (controller, service,
  repository, routes, schemas, serializers, `__tests__`). Next.js (`src/`) and MCP
  (`mcp/`) are adapters. SDK resources live in `sdk/src/resources` with tests.
  New MCP tools must pass `MCP_TOOL_POLICY` and the module-boundary test.
- Issue rows (and Issue-owned rows such as labels links and events) are written only through the Issues repository/service. Add a narrow repository function if needed; `apps/api/src/modules/issues/__tests__/issue-write-boundary.test.ts` must pass. Notification producers filter recipients with `filterEnabledRecipients`.
- No new Core permissions or feature flags: use `projects.view` / `projects.edit`
  with `requireModules`.
- Prisma schema lives in `apps/api/prisma/schema/*.prisma`. Put new models in a
  new file where sensible. Name migrations with your assigned timestamp prefix.
  Migrations are additive unless your issue says otherwise, and any backfill is
  in the same migration.
- UI follows `.agents/rules/frontend`. Every slice includes empty, loading and
  error states, keyboard access, and no colour-only signals. No page shells.
- Do not edit unrelated files, reformat, or add `eslint-disable` comments. Do not
  write status docs.

## The host is small (7 GB RAM, shared)

- Install dependencies once in your worktree: `pnpm install --frozen-lockfile --prefer-offline`.
- Never run `next build`, `pnpm build`, the root `pnpm typecheck`, or an
  unfiltered test suite.
- Wrap heavy commands in the shared lock with a heap cap:
  `flock /tmp/876-lc.lock env NODE_OPTIONS=--max-old-space-size=5120 <cmd>`
- Prisma client: `flock /tmp/876-lc.lock pnpm generate`
- API types: `flock /tmp/876-lc.lock env NODE_OPTIONS=--max-old-space-size=5120 pnpm --filter @876/projects-api typecheck`
- SDK types: `pnpm --filter @876/projects typecheck`. MCP: `pnpm --filter @876/projects-mcp typecheck`.
  App types (UI issues only): `flock /tmp/876-lc.lock env NODE_OPTIONS=--max-old-space-size=5120 pnpm exec tsc --noEmit`.
- Tests by path only: API `pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts <paths>`;
  always include `src/modules/module-boundaries.test.ts` and `src/modules/issues/__tests__/issue-write-boundary.test.ts`;
  web `pnpm exec vitest run --config vitest.config.ts <paths>`; SDK and MCP from their package with paths.
- DB-backed tests and migration checks: only if a local Postgres answers on
  `127.0.0.1:55438`, using a database named `lc_<issue>` that you drop afterwards.
  Never point at any other host. If none is running, report the check as not run.

## Final report (execution report body, under 30 lines)

1. Implemented, by item in your issue.
2. Not done or deferred, and why. Partial is acceptable. A false claim is not.
3. Checks: command, result, observed / not run.
4. Public contracts other issues need (services, routes, SDK methods, models, migrations).
5. Decisions that deviate from the plan.
