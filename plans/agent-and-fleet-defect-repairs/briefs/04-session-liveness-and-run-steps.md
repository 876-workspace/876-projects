# Keep working sessions alive and show real step progress

Phase 4 · Issue PROJ-1162 · Also delivers PROJ-1110 and the rest of PROJ-1084

## Continue from the existing work

An earlier worker started this phase and stopped when its account ran out. Its unfinished work is committed on this branch and there is no report. Before you edit anything:

1. Read `git diff origin/fix/agent-and-fleet-repairs...HEAD` in full.
2. Compare it with each requirement below and list what is done, partly done and missing.
3. Keep what is right, finish what is partly done, and do what is missing. Do not start again or redo finished work.

Phases 1, 3 and 10 are merged into this branch. Their changes are not yours to edit. A few tests time out while the machine is busy, so run a failing file alone before you treat it as broken.

## Objective

A session that is calling 876 tools stays open, sits only on the Issue it claimed, and shows true step progress.

## Current code

- `endOrphanExecutions` (`apps/api/src/modules/delivery/delivery.execution-sweep.ts`) ends an Execution with no live binding and no server activity for 15 minutes ("No process and no heartbeat for 15 minutes"). `reconcile` (`apps/api/src/modules/agent-sessions/agent-session.repository.ts`, about line 505) has separate one-hour and 10-minute rules.
- `lastServerActivityAt` moves only on session updates, events and telemetry. Plain reads and writes through the MCP server do not move it. `touchExecutionActivityIfStale` (`apps/api/src/modules/runtime/runtime.repository.ts:913`) is a throttled writer to reuse.
- Session end is refused by `mcp/src/agent-session-tools.ts`, about line 1265: "does not match the bound session". Real case: agex_01a29d43772f7069985c18dbc2fa071a was ended as lost while its orchestrator worked, and the connection was bound to the older agex_01a29ba40fb071398409893692b09005.
- Pull request 530 stopped one path that moved a caller to the Brief's Issue. Find any other: hook start, resume, compaction, the no-Issue record, and the most recent claim on the machine.
- Phase 1 removed Run steps from the session list and gave workers their own step.

## Requirements

1. Any authenticated 876 call that carries a session counts as activity, written at most once a minute per session, without slowing or failing the call.
2. A session ended only as `lost` resumes when the same native session calls again. One ended on purpose, by its parent or with its Run does not.
3. After a resume, restart or compaction the connection binds to the newest open session of the same native session. A caller may end an earlier session of its own native session. It may not end anyone else's.
4. Hook-started sessions never take an Issue from another session, the no-Issue record or a recent claim. The board shows the claimed Issue or "no Issue".
5. A step's stored status follows its work: running when a worker starts, in review or the nearest existing status when its pull request opens, and completed when its Brief completes or its phase Issue is Done. Reuse the cascade and Phase 3's Brief closing; add no second mechanism.

## Out of scope

Live view design. `delivery.run-finalize.ts` except to call an existing helper.

## Verification

Tests for each item, including 20 minutes of tool calls with no heartbeat, a lost session that calls again, and an attempt to end another agent's session. All tests in `agent-sessions`, the sweep tests, `mcp/src/agent-session-tools.test.ts`, the hook tests in cli, and typechecks of api, mcp, cli and sdk.

## Constraints

- Work only in `/root/wt/proj-repairs-p4` on branch `fix/session-liveness-and-run-steps` (already checked out, dependencies installed). Edit and report; the orchestrator commits, pushes and merges.
- Reproduce each defect in a failing test before you change the code.
- Pre-launch: replace wrong code outright. Add no compatibility layers or version fields.
- Leave generated files alone unless the package script regenerates them. Do not start servers, deploy, or call the live service to change data. Do not start other agents.
- Run changed test files with `pnpm --filter <package> exec vitest run <files>`, one command at a time. Packages: `@876/projects-api`, `@876/projects-mcp`, `@876/agent-runtime` (cli), `@876/projects` (sdk). Typecheck each package you changed with `pnpm --filter <package> typecheck`; build the sdk first if types look stale.
- If a test fails, check whether it also fails on `origin/main` and record the result. Never delete or weaken a test to make it pass.
- Finish every item without stopping to ask. If one can't be done, finish the rest and say why in the report.
- Write plain English in text people read: full sentences, no internal nicknames.

## Deliverables

The changes, and `plans/agent-and-fleet-defect-repairs/reports/04-session-liveness-and-run-steps.md` with: Summary, Changes (one entry per Issue with cause and fix), Changed files, Verification (table), Deviations, Known limitations.
