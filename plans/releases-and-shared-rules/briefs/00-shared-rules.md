# Shared rules for every brief in this run

Read this first, then only your brief. Do not read `plan.md`, other briefs or other reports unless your brief names a
section.

## Working

- Work only in the checkout and branch your brief names. Community work happens in `/root/projects/876-projects` on
  `feature/releases-and-shared-rules` (the user assigned it to this run on 2026-11-15; no other agent uses it now).
  Monorepo work happens in `/root/projects/876-releases-wt` on `feat/releases-and-shared-rules`. Never touch any
  other checkout or branch, including `/root/projects/876`.
- pnpm only. Use the harness's native edit tools.
- Do not commit, push, merge, deploy, publish, run `netlify`/`vercel` with `--prod`, or change provider settings.
- Do not run `tsc` for the web app, `apps/api` or `sdk` on the main host (it runs out of memory). MCP typecheck is
  allowed: `cd mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit`.
- Integration tests use the test Postgres container `876-projects-issues-test-postgres` (127.0.0.1:55438, trust auth) with
  a throwaway database you create and drop. Never point anything at a database URL from an `.env` file.
- Prisma migrations: create with `pnpm --filter @876/projects-api prisma migrate dev --create-only` against the throwaway
  database; never run `migrate deploy` against a shared URL.

## Rules of this run

- **Everything is v0** (decision D01): software versions `0.x.y`, format versions `0` or absent, no `V1`/`V2` names, no
  compatibility shims, aliases, redirects or dual readers. Revision counters and history stay as they are.
- **Text.** Every agent-facing string (tool and parameter descriptions, error messages, rule files, CLI output, UI copy)
  comes from `plans/releases-and-shared-rules/guidance/`. Copy it exactly. If a string you need is missing, write
  `TODO(guidance): <what is needed>` in the code and list it in your report. Do not invent instruction text.
- Follow `AGENTS.md` and the rule index rows your change matches. Projects business rules, authorization and persistence
  belong in `apps/api`; Next.js and MCP are adapters.
- Search for the existing owner before adding a helper, type or dependency.
- No new dependencies unless your brief names them.

## Report

Write `plans/releases-and-shared-rules/reports/<your brief file stem>-report.md`:

1. **Result**: done / partial / blocked, one paragraph.
2. **Changes**: files changed, one line each.
3. **Checks**: each as `command` → result → observed / not-run / could-not-run-here. Never claim a check you did not see.
4. **Deviations**: anything you did differently from the brief, and why.
5. **TODO(guidance)** list.
6. **Findings**: anything outside your scope that looked wrong. Do not fix it.
