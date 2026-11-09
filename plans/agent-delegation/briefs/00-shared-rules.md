# 00 — Shared rules for every phase worker

Read this file completely before your phase brief. Your phase brief wins where it is more specific. The user's direct instructions win over both.

## 1. Where you work

- Tree: `/root/projects/876-projects` (Projects Community, main worktree). Branch: `feature/agent-delegation`. Stay on it.
- **Do not** commit, push, switch branches, stash, reset, rebase, `git clean`, or delete files outside your scope. The orchestrator owns git.
- Other phases may already have left uncommitted changes in the tree. Run `git status` and `git diff --stat` first. Do not revert or reformat changes you did not make. If a previous phase's change blocks you, describe it in your report rather than rewriting it (unless your brief says to change it).
- If your phase was relaunched as a continuation, the previous attempt's report (same path) and its uncommitted edits are your starting point: read them first and continue; do not start over.

## 2. Read order

1. `AGENTS.md` (repository charter) — follow it, except: **do not use the 876 Projects MCP to track this work** and **do not delegate** (the user is running this plan manually).
2. Nothing else up front. Open `plans/agent-delegation/plan.md`, a decision file or an earlier report only when your brief points to a specific section of it.
3. Your phase brief.
4. Rule indexes only as needed: `.agents/rules/code/index.md` (code, types, naming, errors, tests, env, external docs) and `.agents/rules/api/index.md` (Express/API, SDK). Read only matching rows.

## 3. Hard rules

- pnpm only. No new dependency unless your brief allows it; pin exact versions.
- No compatibility shims, dual code paths, deprecation layers or "V2"/"legacy" naming. Replace contracts outright (pre-release).
- Never edit or delete existing Prisma migrations. Schema changes are additive and go in a new migration folder `apps/api/prisma/migrations/<YYYYMMDDHHMMSS>_<snake_name>/migration.sql` with a timestamp later than every existing folder (latest at plan time: `20261108110000_local_external_identities`; check again).
- Business rules, authorization and persistence belong in `apps/api`; Next.js and MCP are adapters. Shared types/contracts go in the SDK (`sdk/src`, package `@876/projects`); add subpath exports in `sdk/package.json` when you add a public module.
- API errors use the registry in `apps/api/src/http/errors.ts` (`projects/<kebab-code>`); IDs come from `apps/api/src/platform/ids.ts` conventions; timestamps follow the surrounding model (Execution/Brief timestamps are BigInt **seconds**).
- Secrets never appear in logs, reports, notices or test snapshots. Reuse `redactSecrets` (`cli/src/launch.ts`) or its moved location.
- Scope: edit only the paths your brief lists (plus tests next to them, and docs the brief names). If you must touch something else, keep it minimal and list it under "Out-of-scope edits" in your report with the reason.
- Formatting: run Prettier **only on files you changed**: `pnpm exec prettier --write <file> [<file>…]`. Never run a formatter, `eslint --fix` or codemod over a directory or the repo.
- Lint only changed files: `pnpm exec eslint <file> [<file>…]`.
- Do not touch: `~/.local/bin/*`, `~/.claude*/settings*.json`, `~/.codex/*`, any harness config, `.env*` files, production services, Netlify, DNS. (Phase 01 creates repo files that the orchestrator installs later.)
- Do not run `eight76 agent run`, launch other agents, or read other agents' logs or transcripts.
- Do not run long-lived servers in the foreground; if a test needs one, start it inside the test.

## 4. Host limits (7 GB RAM; other sessions use 4–5 GB)

- **Never** run `tsc --noEmit` for the web root, `apps/api` or `sdk`; it is OOM-killed and can take down the user's VS Code tunnel. State "types not checked on this host" for those packages and re-read your changes for `null`/`undefined` mismatches, Prisma field types (BigInt vs number) and missing `await`.
- Allowed typechecks (one at a time):
  - MCP: `cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit`
  - CLI: `cd /root/projects/876-projects/cli && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` — run once; if it is killed or OOMs, record "could not run here".
- Keep any `NODE_OPTIONS=--max-old-space-size` ≤ 3072. Run heavy commands one at a time. If `free -m` shows < 1200 MB available, wait or skip and say so.
- Do not build Next.js (`next build`) in this run.

## 5. Tests

- Unit tests sit next to code (`*.test.ts`). Run only the files you touched or added, per package:
  - CLI: `pnpm --filter @876/agent-runtime exec vitest run <path…>`
  - MCP: `pnpm --filter @876/projects-mcp exec vitest run <path…>`
  - SDK: `pnpm --filter @876/projects exec vitest run <path…>`
  - API: `pnpm --filter @876/projects-api exec vitest run <path…>`
- DB integration tests use only the loopback container `876-projects-issues-test-postgres` (127.0.0.1:55438, trust auth). The delivery suite (`pnpm test:api:delivery-db`, config `apps/api/vitest.delivery-db.config.ts`) uses database `delivery_test`; follow its setup, never point tests at any other database. If the container is not running, record "could not run here" — do not start or reconfigure Docker.
- After changing `apps/api/prisma/schema/*.prisma`, run `pnpm --filter @876/projects-api generate`.
- New behaviour needs tests; changed behaviour needs updated tests. Delete tests only for code you removed.

## 6. Verification you must record

For every check: the exact command, the result, and whether it was **observed**, **not run** (why) or **could not run here** (why). Never claim a check you did not observe.

## 7. Documentation

Update the doc that describes a contract you changed in the same phase (READMEs for CLI commands, `docs/projects/mcp-agent-guide.md` for MCP tools, `docs/architecture/*` for architecture). Phase 07 does the broad guidance rewrite; do not rewrite guidance text in earlier phases unless your brief says so.

## Agent-facing text (every phase)

All text an agent reads — MCP instructions, guidance seeds, cards, troubleshooting artifacts, tool and parameter descriptions, hook context lines, the worker prompt, notices, recovery reports, `eight76` output lines meant for agents, and error messages — is written by the orchestrator in `plans/agent-delegation/guidance/` (index: `guidance/README.md`). Install it **verbatim** where your brief says; interpolate only the `{placeholders}`. Do not write, shorten or "improve" agent-facing text yourself. If you need text that is not there, use `TODO(guidance): <purpose>` in code and list it under "Not done" in your report; the orchestrator writes it and installs it during review. Tests that assert text should assert the installed text.

## 8. The report (mandatory)

Before you stop **for any reason** (done, blocked, context limit, quota, error), write `plans/agent-delegation/reports/NN-<slug>-report.md` (NN and slug exactly as your brief's file name). If you run low on context, write the report first, then continue. Template:

```markdown
# Phase NN report — <title>

Status: complete | partial | blocked
Worker: <harness> / <model> / <effort>
Started: <UTC time> Ended: <UTC time>

## Summary

<3–8 sentences: what now works, in plain words>

## Changes

| Path | Change |
| ---- | ------ |

## Contracts added or changed

<endpoints, tool names + input/output, CLI commands + flags, env vars, file formats, DB columns/tables, error codes — exact names>

## Decisions taken during implementation

<anything the brief left open and how you resolved it, with the reason; anything you deviated from and why>

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |

## Out-of-scope edits

<path — reason, or "none">

## Not done / remaining work

<precise list a continuation worker can pick up, with file and function names; or "none">

## Notes for later phases

<facts the next phases need: function names to reuse, gotchas, test fixtures>
```
