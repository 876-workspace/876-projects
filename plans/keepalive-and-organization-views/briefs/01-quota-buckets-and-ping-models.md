# Quota buckets and ping models

Issue: PROJ-297. Decisions: D03.
Repository: /root/wt/delegation-service (branch feat/delegation-service-defaults). Edit only there. Do not commit.
Read `AGENTS.md`, `cli/README.md` and the plan `plans/keepalive-and-organization-views/plan.md` first.
Never open or read token files: `oauth_creds.json`, `antigravity-oauth-token`, `.credentials.json`, or token fields in `auth.json`.
Write your report to `plans/keepalive-and-organization-views/reports/` and finish with the execution report.

## Objective
The bucket catalog lists the real quota buckets of 2026-12-03 and a working ping model and effort for each.

## Current code
- `cli/src/daemon/buckets.json`: rows `{harness, models, bucket, windows, probeModel?}`. Rows: agy claude (probe `claude-sonnet-5-5-low`), agy argon (`gemini-4-argon-*`, `gemini-pro-orchestrator-*`, weekly only), agy gemini (probe `gemini-3.8-flash-low`, withdrawn), codex (no probe), claude (no probe).
- `cli/src/daemon/buckets.ts`: zod `rowSchema`, `SEED_BUCKET_ROWS`, `readBucketOverrides(homeDir)` reads `~/.876/buckets.json` first.

## Target shape
1. Rename `probeModel` to `ping: {model: string, effort?: 'low'|'medium'|'high'}` (no compatibility alias). Update every reader (`grep -rn probeModel cli sdk apps`).
2. Rows:

| Harness | Bucket | Models | Windows | Ping |
|---------|--------|--------|---------|------|
| claude | claude | `*` | five_hour, weekly | `{model: 'claude-haiku-5-5', effort: 'low'}` |
| codex | codex | `*` | five_hour, weekly | `{model: 'gpt-6-luna', effort: 'low'}` |
| agy | gemini | `gemini-*`, `gemini-pro-orchestrator-*` | five_hour, weekly | `{model: 'gemini-4-hydrogen-low'}` |
| agy | claude | `claude-*`, `gpt-oss-*` | five_hour, weekly | `{model: 'claude-sonnet-5-5-low'}` |

   Delete the `argon` row. Argon models fall into `gemini` via `gemini-*`.
3. Add `isPingModelOffered(row, offeredModels: string[]): boolean` in `buckets.ts`, used by Phase 2. For agy, offered models come from `agy models` (first column), cached for 24 hours in the daemon state folder.
4. Any code that reports an `argon` bucket (usage reader, fleet quota windows, web labels) maps it to `gemini`: `grep -rni argon cli sdk apps web --include=*.ts --include=*.tsx`.

## Tests
- `buckets.test.ts`: the seed parses; `gemini-4-argon-high` resolves to bucket `gemini`; an override row still wins; `isPingModelOffered` true and false.
- Run `pnpm --filter @876/projects-cli test -- buckets` and the typecheck.

## Out of scope
Sending pings (Phase 2).
