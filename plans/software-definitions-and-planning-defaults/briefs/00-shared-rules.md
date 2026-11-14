# 00: Shared rules for every worker

Read this file completely before your brief. Your brief wins where it is more specific. The user's direct instructions win over both.

## 1. Where you work

- **Community briefs**: repository `/root/projects/876-projects`, branch `feature/software-definitions-and-planning-defaults`. Stay on it.
- **Phase 10**: repository `/root/projects/876`, branch `feat/projects-software-map-inputs`. Stay on it.
- **Never** commit, push, switch branches, stash, reset, rebase, `git clean`, or delete files outside your scope. The orchestrator owns git.
- Run `git status` and `git diff --stat` first. Earlier briefs may have left uncommitted changes. Do not revert or reformat changes you did not make. If an earlier change blocks you, describe it in your report.
- If your prompt says you are a continuation, the report at the same path and the uncommitted edits are your starting point. Read the report and the review appended to it, then continue. Do not start over.

## 2. Read order

1. This file.
2. Your brief.
3. Only the parts of other files your brief names: a section of a `guidance/` file, a code file. Do **not** read `plan.md`, `runbook.md`, other briefs, reports, decision files, `research/` or `references/` unless your brief names them.
4. Rule indexes only when your brief says so: `.agents/rules/code/index.md`, `.agents/rules/api/index.md`.
5. Do **not** use the 876 Projects MCP for this run, and do **not** delegate or launch other agents.

## 3. Hard rules

- pnpm only. No new dependency.
- No compatibility shims, dual code paths, deprecation layers, aliases, or `V2`, `legacy`, `new` in a name. When the brief replaces a contract, replace it outright and update every caller.
- Do not duplicate logic. Reuse the functions your brief names. If a named function does not fit, stop that step and report it.
- Never make a call optional (`fn?.()`) to get past a test mock. Fix the mock.
- Never edit or delete existing Prisma migrations. A schema change goes in a new folder `apps/api/prisma/migrations/<timestamp>_<snake_name>/migration.sql` with the exact timestamp your brief gives. After changing `apps/api/prisma/schema/*.prisma`, run `pnpm --filter @876/projects-api generate`.
- Business rules, authorization and persistence belong in `apps/api`. Next.js, MCP and CLI are adapters. Shared types and contracts go in the SDK (`sdk/src`, package `@876/projects`). When you add a public SDK module, add its subpath export to `sdk/package.json` and `sdk/public-exports.json`.
- API errors use the registry in `apps/api/src/http/errors.ts`. Ids come from `generateId(<entity>)` in `apps/api/src/platform/ids.ts`.
- **Text that an agent or a user reads** (definitions, labels, guidance, templates, tool and parameter descriptions, error messages, interface copy) comes only from `plans/software-definitions-and-planning-defaults/guidance/` or from your own brief, where it is given in backticks or in a fenced block. Copy it character for character. Never write, shorten, reorder or improve it. If you need text that is not there, write `TODO(guidance): <purpose>` in the code and list it under "Not done".
- Secrets never appear in code, logs, reports, snapshots or fixtures.
- Scope: edit only the files your brief lists, plus tests next to them. If you must touch anything else, keep it minimal and list it under "Out-of-scope edits" with the reason.
- Format only files you changed: `pnpm exec prettier --write <file> [<file>…]`. Lint only files you changed: `pnpm exec eslint <file> [<file>…]`. Never run a formatter, `eslint --fix` or a codemod on a directory.
- **Databases**: never run `prisma migrate deploy`, `migrate dev`, `db push` or any command that writes to a database unless your brief names the exact loopback URL. `apps/api/.env` points at a remote database.
- Do not touch harness configuration, `.env*` files, production services, Netlify or DNS. Do not read other agents' logs or transcripts. Do not run long-lived servers in the foreground.

## 4. Host limits (7 GB RAM, shared with other sessions)

- **Never** run `tsc`, `pnpm typecheck` or `pnpm build` in the repository root, `sdk` or `apps/api`. Write "types not checked on this host" for those packages, then re-read your changes for `null` versus `undefined`, BigInt versus number, and missing `await`.
- Allowed type-checks, one at a time:
  - MCP: `cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit`
  - CLI: `cd /root/projects/876-projects/cli && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit`
- If `free -m` shows under 1200 MB available, wait or skip and say so.

## 5. Tests

Run only the files you touched or added:

- SDK: `pnpm --filter @876/projects exec vitest run <path…>`
- API: `pnpm --filter @876/projects-api exec vitest run <path…>`
- MCP: `pnpm --filter @876/projects-mcp exec vitest run <path…>`
- CLI: `pnpm --filter @876/agent-runtime exec vitest run <path…>`
- Web: `pnpm exec vitest run <path…>` from the repository root

DB integration tests use only the loopback container `876-projects-issues-test-postgres` (127.0.0.1:55438). If it is not running, record "could not run here"; do not start or reconfigure Docker.

New behaviour needs tests. Changed behaviour needs updated tests. Delete tests only for code you removed.

## 6. Verification you must record

For every check: the exact command, the result, and **observed**, **not run** (why) or **could not run here** (why). Never claim a check you did not observe.

## 7. The report (mandatory)

Before you stop **for any reason** (done, blocked, context limit, quota, error), write `plans/software-definitions-and-planning-defaults/reports/<your brief file name without .md>-report.md`. If you run low on context, write the report first, then continue. If the file exists from your own earlier attempt, overwrite it but keep every `## Orchestrator review` section at the end.

```markdown
---
brief: 01-vocabulary-and-kinds
status: complete | partial | blocked
result: one sentence
worker:
  harness: agy
  account: agy2
  model: gemini-3.8-flash-high
  effort: high
started: 2026-11-20T12:00:00Z
ended: 2026-11-20T12:40:00Z
attempt: 1
---

# Phase 1 report: <brief title>

## Outcome

<complete, partial or blocked, and what now works, in 3–8 plain sentences>

## Changes

| Path | Change |
| ---- | ------ |

## How it works now

<Explain what you built to someone who will not read the code: where it starts, each step in order as `path#function`, the rules it applies and where each is enforced, and the first file to read. 5–15 lines.>

## Contracts added or changed

<exact names of types, exports, tools, inputs, outputs, columns, error codes; or "none">

## Decisions taken and deviations

<anything the brief left open and how you resolved it; anything you did differently and why; or "none">

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |

## Out-of-scope edits

<path: reason, or "none">

## Not done

<a precise list a continuation worker can pick up, including every TODO(guidance); or "none">

## Notes for the orchestrator

<facts the next briefs need; or "none">
```

Fill `worker` with your actual harness, account, model and effort. Times are UTC. `attempt` is 1 unless your prompt says you are a continuation.
