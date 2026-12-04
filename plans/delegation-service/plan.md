# Delegation service defaults and launch checks

Project: PROJ
Issue: PROJ-281
Goal: Worker delegation through the eight76 service

Owner, 2026-12-03: the eight76 delegation service, not the orchestrator, should know how to call each
harness, always launch it with full access, confirm the worker is running, watch it and know each
harness's quota messages. Tracking problems must never block work. Implementation with Codex and Claude
Sonnet workers.

## Summary

Orchestrators fail to launch or track workers for reasons that have nothing to do with the work: a wrong
parent ID refuses the launch, fair-share and slot limits hold it with memory free, a requested effort is
ignored when a profile matches, only Claude and Codex get full access, and `delegate` returns before
any process exists. Fleet output also lists one account per machine reading. This plan makes the
service own the launch: one short command, full access by default, holds only for machine safety,
a confirmed process ID, quota messages in the catalog, and one account per subscription. Work happens
on branch `feat/delegation-service-defaults` in `/root/wt/delegation-service`.

## Decisions

- D01 Full access for every delegated harness
- D02 Launch profiles name installs; model and effort come from the request
- D03 Only machine safety holds or refuses a launch
- D04 A launch without a calling session starts one for the caller
- D05 Harness failure messages in their own catalog file
- D06 Accounts grouped by account reference, with a lapsed status

Owner, 2026-12-03, later: Claude's own sub-agents always show as untitled or `general-purpose`, with no
checklist. Phase 7 added.

## Phases

### Phase 1
Short delegate command, harness defaults and full access. Brief 01. Covers PROJ-285.

### Phase 2
Launches held only for machine safety, and launches without a calling session. Brief 02. Covers PROJ-282.
Runs after Phase 1: both change `commandDelegateInner` in `cli/src/cli.ts`.

### Phase 3
One fleet account per subscription. Brief 03. Covers PROJ-284. Runs beside Phase 1.

### Phase 4
Harness failure messages in the AI catalog. Brief 04. Covers PROJ-286. Runs after Phase 3, beside Phase 2.

### Phase 5
Launch confirmation in `delegate`. Brief 05. Covers PROJ-283. Runs after Phase 2.

### Phase 7
Claude sub-agent sessions, titles and plans. Brief 07. Covers PROJ-287 and PROJ-264. Runs beside the
others; it stays in `cli/src/integration/` and the MCP session tool.

### Phase 1 continued
Brief 08. Finishes Brief 01 after the quota stop.

### Phase 3 continued
Brief 09. Finishes Brief 03 after the quota stop.

### Phase 6
Documentation. Brief 06. Pages on the delegate command, launch holds and fleet accounts, published with
`docs.write`.

## Risks

- `fix/fleet-execution-state` (PROJ-268, PROJ-267, PROJ-266) is unmerged and changes `cli/src/daemon/engine.ts`,
  `cli/src/daemon/queue.ts` and `apps/api/src/modules/execution-requests/`. Phase 2 touches the same admission
  policy; whichever merges second resolves the conflict. No phase here changes how a worker exit is recorded.
- hz-main is short of memory (swap full on 2026-12-03). At most two workers run at once.

## Verification

Each phase runs its scoped Vitest files and `pnpm --dir cli typecheck` (and `sdk` or `apps/api` typecheck when
touched). Before the pull request, the orchestrator runs the CLI, SDK and touched API test suites once and
launches one real worker with the new short command.