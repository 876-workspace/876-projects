# Fewer calls from the CLI, hooks and MCP server

Issue: PROJ-1214. Branch: `perf/session-reads-finish-02-fewer-calls`, from the Phase 1 branch once its pull request is open (rebase onto `perf/session-reads-finish` after Phase 1 merges). Report: `plans/projects-api-session-reads-finish/reports/02-fewer-tool-calls.md`. Read `plan.md`, D01, D02 and Phase 1's report first.

## Objective

Our own tools make at least 70% fewer requests to the Projects API for the same work, and queued work starts on an idle machine within 60 s (D01).

## Start from

1. `git merge origin/wip/session-reads-cli`, resolving against `main` and Phase 1.
2. Read the seed's report: `plans/projects-api-compute/reports/02-fewer-tool-calls-report.md` (on the seed branch). It models 2,476 to 1,006 requests (59%) in one hour of an orchestrator with three workers, and lists what still arrives later.
3. Review every seed change; list what you kept, changed and dropped.

## What the seed already does

- Shared on-disk cache (`cli/src/local-cache.ts`): a burst of hooks makes one read; session views kept 60 s.
- Combined session updates (`cli/src/session-updates.ts`, `cli/src/daemon/session-update-flush.ts`): activity at most once a minute, plan changes within 15 s, the last always sent.
- Daemon worker reads every 120 s (`cli/src/daemon/engine.ts` `sessionPollMs`); command poll at most 30 s while workers run.
- One service-token store for hooks, daemon, CLI and MCP; agent configuration and runtime capabilities kept 5 minutes.
- State reads in hooks and MCP go through `readSessionState` (`cli/src/session-state.ts`).

## Requirements

1. **Use Phase 1:** `readSessionState` and the daemon's worker poll call `view=status` with `If-None-Match`, so unchanged sessions cost a `304`.
2. **Reach 70%:** recount the same modelled hour with the request-counting harness the seed used. If still under 70%, apply the seed report's follow-ups in this order until it is met: activity line at most every 2 minutes; capture events flushed every 60 s; command poll 60 s while busy; notices read every 60 s. Stop when 70% is reached and report what each step cost in delay.
3. **Idle start (D01):** command polling backs off to at most 60 s when idle and resets on activity or a new command. Test that queued work starts within 60 s.
4. A killed process leaves no stale cache that hides a change: test it.
5. Fix `delegate-cli.test.ts` if it still expects behaviour from before `310405fbc`.

## Behaviour table

| Situation | Seed | After |
| --- | --- | --- |
| Burst of 50 hooks | one read | one read |
| Unchanged session polled | full read every 120 s | `304` every 120 s |
| Idle machine gets queued work | up to 60 s | up to 60 s |
| Requests in the modelled hour | 1,006 (59% fewer) | at most 743 (70% fewer) |

## Constraints

- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Scope: `cli/**`, `mcp/**`, `sdk/src/**` only where the client needs it. Do not change `apps/api` except a test fixture.
- No compatibility path for old CLIs.

## Verification

`npx vitest run` in `cli` and `mcp` (CLI had 79 failures at `HEAD` before the seed: report the count before and after and fix any you introduce), `npx tsc --noEmit` in `cli`, `mcp` and `sdk`, eslint on changed files. Report each command with its result and the request table before and after.

## Deliverables

Conventional commits, a pull request into `perf/session-reads-finish`, and the report: Summary, Changes, Changed files, Verification table, Deviations, Known limitations, Follow-up actions.
