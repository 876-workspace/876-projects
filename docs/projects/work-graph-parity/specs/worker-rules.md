# Worker brief: 876 Projects parity initiative

You implement ONE slice of `docs/projects/work-graph-parity/plan.md`. Read section 1 (findings), 2 (decisions), 6 (rules), and your slice. Read `AGENTS.md`, then only the `.agents/rules` rows matching your work. You are authorized to make design decisions inside your slice; do not stop to ask. Finish the slice; do not stop after investigating.

## Rules
- Work ONLY in your assigned worktree and branch. Commit there as you go, in small focused Conventional Commits explaining what and why. No AI attribution, co-author lines or session links in commits (a hook rejects them).
- Never push, open PRs, deploy, touch production, or use any `.env*` production credentials. Report progress on the 876 session named in your assignment using the 876 Projects MCP tools: at the start call `projects_session update` with `session` set to your session id and a short `tasks` plan, then keep statuses and `note` current at each meaningful step, not as heartbeats. When finished, call the `execution.report` workflow (execution = your session id, status final, result, bodyMarkdown) and `projects_session end`. Do not call `projects_session start`, or create Issues. If those tools are unavailable, carry on and say so in your final message.
- Search for an existing owner before adding anything. Vocabulary: Run (not Delivery), tenantId (not workspaceId), Goal stays Project-scoped.
- Business rules live in `src/server`; Next.js and MCP are adapters. Follow neighbouring module patterns (controller, service, repository, routes, schemas, serializers, `__tests__`), SDK resource patterns in `sdk/src/resources` with SDK tests, and MCP policy (`MCP_TOOL_POLICY`, module-boundary test).
- Never use new Core permissions or feature flags: `projects.view` and `projects.edit` plus `requireModules`.
- Name migrations with your assigned timestamp prefix. Migrations are additive unless your slice says otherwise. Keep new models in new `prisma/schema/*.prisma` files where sensible, to minimise merge conflicts.
- Do not edit unrelated files, reformat, or add compatibility shims. Do not write status docs; update existing docs only if your slice changes what they state.

## This host is shared and low on RAM and disk
- Other sessions run builds here. Never run `next build`, `pnpm build`, the whole root `pnpm typecheck`, or an unfiltered test suite.
- Wrap every heavy command in the shared lock with a heap cap:
  `flock /tmp/876-parity.lock env NODE_OPTIONS=--max-old-space-size=5120 <cmd>`
- Generate client: `flock /tmp/876-parity.lock pnpm generate`
- Server types: `flock /tmp/876-parity.lock env NODE_OPTIONS=--max-old-space-size=5120 pnpm exec tsc --noEmit -p src/server/tsconfig.json`
- SDK types: `pnpm --filter @876/projects typecheck`; MCP types: `pnpm --filter @876/projects-mcp typecheck`; app types (UI slices only): `pnpm exec tsc --noEmit`.
- The test configs are fixed on the integration branch; on other branches, tests may need the same `ssr.resolve` fix.
- After merging or regenerating schema, run `pnpm generate` again before tsc.
- Tests by path only: `pnpm exec vitest run --config src/server/vitest.config.ts <paths>`, web `--config vitest.config.ts <paths>`, SDK and MCP from their package with explicit paths.
- Migration check against the isolated local Postgres only: `psql postgresql://postgres@127.0.0.1:55438/postgres -c 'create database parity_<slice>'`, then run prisma migrate deploy with the database URL env var from `prisma.config.ts` pointing at `postgresql://postgres@127.0.0.1:55438/parity_<slice>`. Never point at any other host. Drop your database when finished.

## Final message (under 25 lines; it is your report)
1. Commits (short hash and subject).
2. Implemented, by plan item.
3. Not done or deferred, and why. Be explicit; partial is acceptable, a false claim is not.
4. Exact checks: command, result, observed or not run.
5. Public contracts other slices need (service function names, routes, SDK methods, models).
6. Decisions that deviate from the plan.
