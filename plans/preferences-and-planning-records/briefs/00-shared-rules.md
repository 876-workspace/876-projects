# 00: Shared rules for every worker

Read this file completely before your brief. Your brief wins where it is more specific. The user's direct instructions win over both.

## 1. Where you work

- **Community phases**: repository `/root/projects/876-projects`, branch `feature/preferences-and-planning-records`. Stay on it.
- **Phase 13 (Cloud)**: repository `/root/projects/876`, branch `feat/projects-model-guidance`. Brief 13 says how it is created. Stay on it.
- **Never** commit, push, switch branches, stash, reset, rebase, `git clean`, or delete files outside your scope. The orchestrator owns git.
- Run `git status` and `git diff --stat` first. Earlier briefs may have left uncommitted changes. Do not revert or reformat changes you did not make. If an earlier change blocks you, describe it in your report instead of rewriting it.
- If you are a continuation (your prompt says so), the previous attempt's report (same path) and its uncommitted edits are your starting point: read them and continue. Do not start over.

## 2. Read order

1. This file.
2. Your brief (`briefs/NNx-slug.md`).
3. Only the parts of other files your brief names (a section of the phase brief, a section of a `guidance/` file, a code file). Do **not** read `plan.md`, other briefs, other reports or decision files unless your brief names them.
4. Rule indexes only when your brief says so: `.agents/rules/code/index.md`, `.agents/rules/api/index.md`.
5. Do **not** use the 876 Projects MCP for this run, and do **not** delegate or launch other agents.

## 3. Hard rules

- pnpm only. No new dependency unless your brief allows it, and pin exact versions.
- No compatibility shims, dual code paths, deprecation layers, aliases or "V2"/"legacy"/"new" naming. When the brief replaces a contract, replace it outright and update every caller.
- Do not duplicate logic. Reuse the functions your brief names. If you believe a named function does not fit, stop that step and report it.
- Never make a call optional (`fn?.()`, `obj?.method()`) to get past a test mock. Fix the mock.
- Never edit or delete existing Prisma migrations. Schema changes go in a new folder `apps/api/prisma/migrations/<YYYYMMDDHHMMSS>_<snake_name>/migration.sql`. Use the exact timestamp your brief gives. If none is given, use one later than every existing folder (latest at planning time: `20261109010000_execution_notices`).
- After changing `apps/api/prisma/schema/*.prisma`, run `pnpm --filter @876/projects-api generate`.
- Business rules, authorization and persistence belong in `apps/api`. Next.js and MCP are adapters. Shared types and contracts go in the SDK (`sdk/src`, package `@876/projects`). When you add a public SDK module, add its subpath export to `sdk/package.json` and `sdk/public-exports.json`.
- API errors use the registry in `apps/api/src/http/errors.ts`. Ids come from `generateId(<entity>)` in `apps/api/src/platform/ids.ts`; add a prefix entry when your brief introduces an entity. Timestamps follow the surrounding model (most are BigInt **seconds**).
- **Agent-facing text** (instructions, guidance, templates, tool and parameter descriptions, error messages, notices, prompts, CLI lines meant for agents) comes only from `plans/preferences-and-planning-records/guidance/`. Copy it exactly. Never write, shorten or improve it. If you need text that is not there, write `TODO(guidance): <purpose>` and list it under "Not done".
- Never write the words listed in `guidance/harness-guides.md` §"Trigger words" anywhere.
- Secrets never appear in code, logs, reports, test snapshots or fixtures.
- Scope: edit only the files your brief lists, plus tests next to them. If you must touch anything else, keep it minimal and list it under "Out-of-scope edits" with the reason.
- Formatting: `pnpm exec prettier --write <file> [<file>…]` on files you changed only. Never run a formatter, `eslint --fix` or a codemod on a directory or the repository.
- Lint changed files only: `pnpm exec eslint <file> [<file>…]`.
- **Databases**: never run `prisma migrate deploy`, `migrate dev`, `db push` or any command that writes to a database unless your brief names the exact local URL. Set both `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` to the loopback test database in that command, because `apps/api/.env` points at a remote database.
- Do not touch `~/.local/bin/*`, `~/.claude*/settings*.json`, `~/.codex/*`, any harness configuration, `.env*` files, production services, Netlify or DNS.
- Do not read other agents' logs or transcripts. Do not run long-lived servers in the foreground.

## 4. Host limits (7 GB RAM, shared with other sessions)

**Run `tsc` only in `mcp`. Never run `tsc`, `pnpm typecheck` or `pnpm exec tsc` in the repository root, `sdk` or `apps/api`: one run used 1.6 GB and took the host to 700 MB free (2026-11-09).**

- **Never** run `tsc --noEmit` for the web root, `apps/api` or `sdk`. It is killed for lack of memory and can take down the user's tunnel. Write "types not checked on this host" for those packages, then re-read your changes for `null`/`undefined` mismatches, BigInt vs number, and missing `await`.
- Allowed typechecks, one at a time:
  - MCP: `cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit`
  - CLI: `cd /root/projects/876-projects/cli && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit`. If it is killed, record "could not run here".
- Keep `NODE_OPTIONS=--max-old-space-size` at or below 3072. Run heavy commands one at a time. If `free -m` shows under 1200 MB available, wait or skip and say so.
- Never run `next build`, `pnpm build`, or Docker builds.

## 5. Tests

- Unit tests sit next to the code (`*.test.ts`). Run only the files you touched or added:
  - SDK: `pnpm --filter @876/projects exec vitest run <path…>`
  - API: `pnpm --filter @876/projects-api exec vitest run <path…>`
  - MCP: `pnpm --filter @876/projects-mcp exec vitest run <path…>`
  - CLI: `pnpm --filter @876/agent-runtime exec vitest run <path…>`
  - Web: `pnpm exec vitest run <path…>` from the repository root
- DB integration tests use only the loopback container `876-projects-issues-test-postgres` (127.0.0.1:55438). Delivery suite: `pnpm test:api:delivery-db` (database `delivery_test`). Never point tests at any other database. If the container is not running, record "could not run here"; do not start or reconfigure Docker.
- New behaviour needs tests, and changed behaviour needs updated tests. Delete tests only for code you removed.

## 6. Verification you must record

For every check: the exact command, the result, and **observed**, **not run** (why) or **could not run here** (why). Never claim a check you did not observe.

## 7. Documentation

Update the doc that describes a contract you changed, in the same brief, only where your brief names it. Phase 15 (orchestrator) does the broad documentation pass.

## 8. The report (mandatory)

Before you stop **for any reason** (done, blocked, context limit, quota, error), write `plans/preferences-and-planning-records/reports/<your brief file name without .md>-report.md` (for example `reports/01a-preference-schema-report.md`). If you run low on context, write the report first, then continue. Overwrite it if it already exists from your own earlier attempt, keeping the earlier `## Orchestrator review` sections at the end.

Template (the YAML front matter is required, because it records which agent and model did the work):

```markdown
---
brief: 01a-preference-schema
status: complete | partial | blocked
result: one sentence
worker:
  harness: agy
  account: agy2
  model: gemini-3.8-flash-high
  effort: high
started: 2026-11-09T12:00:00Z
ended: 2026-11-09T12:40:00Z
attempt: 1
---

# Phase 1a report: <brief title>

## Outcome

<complete / partial / blocked, and what now works, in 3–8 plain sentences>

## Changes

| Path | Change |
| ---- | ------ |

## Contracts added or changed

<endpoints, tool names + inputs/outputs, types, env vars, DB columns/tables, error codes: exact names; or "none">

## Decisions taken and deviations

<anything the brief left open and how you resolved it, with the reason; anything you did differently from the brief and why; or "none">

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |

## Out-of-scope edits

<path: reason, or "none">

## Not done

<precise list a continuation worker can pick up, with file and function names, including every TODO(guidance); or "none">

## Notes for the orchestrator

<facts the next briefs need: function names, gotchas, fixtures; or "none">
```

Fill `worker` with your actual harness, account, model and effort. `started` and `ended` are UTC. `attempt` is 1 unless your prompt says you are a continuation.
