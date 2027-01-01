# Findings: finished agents folded away

Line numbers are those of `main` at `5cfd65ee8`. None is about security, money or lost data.

## Failed agents disappear with a completed step of the plan map

- Where: `src/design-system/data/phase-timeline.tsx:161-163`, used by `src/features/agents/presence/plan-map.tsx:207`
- What is wrong: completed steps before the first unfinished one fold into "1 earlier step", with everything on them. An agent on such a step that failed and needs a decision is not visible. Whoever watches the plan map sees "1 need attention" in the header and no row for it.
- What should happen: a completed step with an agent that runs or needs attention stays in view.
- Basis: ran it with one completed step that held a crashed agent. The plan map showed only "1 earlier step". Confidence: high.

## A failed worker with a final report reads "Done"

- Where: `src/features/agents/presence/row-status.ts:320`
- What is wrong: `endedStatus` returns "Done" for any final report before it looks at `outcome === 'failed'`. A worker that failed for a reason outside `ATTENTION_REASONS`, such as `oom` or `max-runtime`, or for no recorded reason, and that had filed a final report, shows a green "Done" and counts as done. The orchestrator takes failed work for finished work. Phase 7 keeps such a row in view, but its words are still wrong.
- What should happen: the row says that it stopped and why, and counts as needing attention.
- Basis: ran it with outcome `failed`, reason `oom` and a final report. The row read "Done". Confidence: high for the display. Not confirmed how often a failed session has a final report; a count in the database would settle it.

## A canceled agent leaves its running child without a parent

- Where: `src/features/agents/presence/row-status.ts:409-417` (`GROUP`) and `execution-list.tsx:754`
- What is wrong: a canceled, lost or replaced agent goes behind the line also when an agent it started still runs. The child shows indented under nothing, or under an unrelated row. The Brief asks to keep only finished parents in view.
- What should happen: a canceled parent with a running child stays in view, as a finished one does.
- Basis: ran it with a canceled parent and a running child. Confidence: high.

## Queued agents are missing from the plan map

- Where: `src/features/agents/presence/plan-map.tsx:49`
- What is wrong: `shown` joins `live`, `attention` and `done`, and leaves out `queued`. A queued agent has no row in the plan map, while the card's header counts it.
- What should happen: queued agents show after the running ones, as in the list and the timeline.
- Basis: read. Confidence: high. Phase 7 replaces this line and its design asks for the waiting agents above the line, so they show now.

## A stopped agent without a report counts as done

- Where: `src/features/agents/presence/row-status.ts:414`
- What is wrong: `done-no-report` counts under "done" in the header, also when the row reads "Stopped" and "Ended without a final report." The header then says "1 done" for an agent that nobody has checked. Phase 7 keeps the row in view and leaves the count alone, as its Brief asks.
- What should happen: such a row counts as needing attention.
- Basis: read. Confidence: high for the behavior. Not confirmed that it is unintended; the owner can settle it.

## The button of folded plan steps is too small to tap

- Where: `src/design-system/data/phase-timeline.tsx:188`
- What is wrong: the "N earlier steps" button has `min-h-5` (20 px). The other buttons of the live view are 44 px high. People on a phone notice it.
- What should happen: a target of 44 px.
- Basis: read. Confidence: high.

## A clean install has no `eight76` command in the MCP package

- Where: `mcp/package.json`, the dependency on `@876/agent-runtime`
- What is wrong: `pnpm install` warns "Failed to create bin at mcp/node_modules/.bin/eight76", because the command points at `dist/cli.js`, which exists only after a build. A developer with a fresh clone has no such command there, also after the build, until the next install.
- What should happen: the command points at a file that is in the repository, or the package is built before the link is made.
- Basis: ran `pnpm install --frozen-lockfile` on a fresh clone. Confidence: high for the warning. Not confirmed that anything in `mcp` calls the command; a search for its use there would settle it.

## A check that can never be true

- Where: `src/features/agents/presence/row-status.ts:224`
- What is wrong: `stale` tests `!execution.live` after line 220 has already returned for that case. Nobody notices it in use; it misleads a reader.
- What should happen: remove the test.
- Basis: read. Confidence: high.

## CI stops before its tests on every pull request

- Where: `apps/api/prisma/schema/calendar.prisma:32`
- What is wrong: `ReminderOffset.retryAt` is a `DateTime` without `@db.Timestamptz(3)`, so `check:database` fails. It is the first command of `pnpm typecheck` in the job `verify`, so the typecheck, the Docs tests, the SDK contracts, the MCP tests and the frontend tests of that job never run. All seven pull requests of this plan show a red `verify`, and a real mistake would look the same.
- What should happen: a migration and the missing attribute, or a baseline entry with a reason.
- Basis: ran `node scripts/check-database-schema.mjs`, and read the log of the job. This branch changes no schema. Confidence: high for the cause on this pull request. Not confirmed that the other six fail for the same reason; their logs would settle it. Repaired since by #699.
