# Agent-created and agent-worked Issues in My Work

## Summary

My Work now returns and shows assigned Issues, Issues created by me or my agents, my agents' current work, events and reminders. A failed section or a module that is off says so. The code is complete against the Brief and uncommitted. The full API and web typechecks did not finish on this host; the changed files were type-checked one by one instead. Nothing has run against a real database or in a browser.

An earlier attempt on this Brief was cancelled and left most of the code in the working tree. This attempt reviewed it, made three small edits (a work-structure import now goes through the module index, formatting of the new lines, a changeset), ran the checks and wrote this report.

**Runs do not reliably carry `createdByUserId`.** Agent work and "created by my agents" depend on it, so both sections will miss work until the paths under Known limitations set it.

## Changes

- The contract replaces `assignedIssues` with `assigned`, `created` and `agentWork`, each `{ items, totalCount, hasMore }`, and adds `modules` and per-section `sectionErrors`. Issue items gain `priority`, `statusCategory`, `projectKey` and `updatedAt`; `projectId` is now nullable.
- Open means workflow category backlog, unstarted or started, resolved once per request. `status` on an item is now the workflow state name.
- Three repository queries replace `listAssignedIssues`. Each filters by tenant, live rows, open state IDs and readable projects, orders by priority then `updatedAt`, and returns at most 50 rows with the full count. Project access is applied inside the queries.
- My agents' Executions are read with one query joined to Runs. An Issue with both a running and a queued Execution shows the running one.
- The page shows the five cards, "Showing 50 of N" with a "View all" link, and separate copy for off, failed and empty.

## Changed files

- `sdk/src/types.ts` (My Work block), `sdk/src/contracts.ts` and `sdk/src/index.ts` (type exports), `sdk/src/resources/my-work.test.ts`
- `apps/api/src/modules/calendar/calendar.repository.ts`, `calendar.service.ts`, `calendar.controller.ts`, `calendar.serializers.ts`
- `apps/api/src/modules/calendar/__tests__/calendar.test.ts`, `__tests__/my-work.repository.test.ts` (new)
- `src/app/(app)/my-work/page.tsx`
- `src/features/projects/components/my-work-sections.tsx`, `my-work-sections.test.tsx`
- `.changeset/projects-my-work-sections.md` (new)

`sdk/src/resources/my-work.ts` needed no edit: it already parses `myWorkSchema`. Other changes in the working tree belong to the metric registry Brief.

## Verification

The linked `node_modules` resolve `@876/projects` to the main checkout's SDK. API and web checks used temporary configs that point at this worktree's `sdk/src`; the configs were deleted afterwards. Commands ran through `eight76 heavy`, with both database URLs set to the invalid address.

| Check | Result |
| --- | --- |
| `vitest run src/modules/calendar --maxWorkers=1` (API) | Passed: 3 files, 116 tests |
| `vitest run src/resources/my-work.test.ts --maxWorkers=1` (SDK) | Passed: 6 tests |
| `vitest run` on `my-work-sections.test.tsx` and `no-raw-colours.test.ts` | Passed: 2 files, 41 tests |
| `pnpm --filter @876/projects typecheck` (4 GB heap) | Failed: 3 errors, in `agent-lineage.test.ts` (2) and `daemon-commands.test.ts` (1), neither changed in this worktree. Ran out of memory at the default heap |
| `pnpm --filter @876/projects-api typecheck` | Not run as written: it would check against the main checkout's SDK |
| API `tsc --noEmit` over the whole package, worktree SDK | Not completed: killed for memory (exit 137), once held as host busy |
| API `tsc --noEmit` limited to the calendar files | Not completed: killed, then heap out of memory |
| TypeScript diagnostics, file by file: the four calendar source files, both calendar test files, `sdk/src/types.ts`, `sdk/src/resources/my-work.ts` | Passed: 0 diagnostics |
| Web `tsc --noEmit` over the whole app, 4 GB heap, worktree SDK | Not completed: killed for memory (exit 137) |
| TypeScript diagnostics, file by file: `page.tsx`, `my-work-sections.tsx`, its test | Passed: 0 diagnostics |
| `eslint` on the page, sections, section test and `src/modules/calendar` | Passed: 0 errors; 2 unused-name warnings on names that were already unused at `HEAD` |
| Prettier | New lines formatted. Some touched files were already unformatted at `HEAD` and were not reformatted as a whole |

## Deviations

- Workflow states come from `listVisibleWorkflowStates`, not `listWorkflowStates`: the latter returns only tenant defaults, which would drop Issues in Team workflows.
- Priority is a string column, so each section reads the ID, priority and update time of every match, ranks them in memory, then loads the top 50.
- "View all" goes to `/issues?view=mine` and `/issues?view=created`. The second lists only Issues I created myself, not my agents'. No Issue filter exists for agent work, so that link goes to `/runs`.
- A priority of `none` shows no priority badge.

## Known limitations

`createdByUserId` is left null on these paths (from reading the code; no data was queried):

| Path | Why |
| --- | --- |
| Plan import (`delivery.plan-import.ts`, the `createRun` call) | Never passes `createdByUserId`, whoever imports |
| `createRun` endpoint (`delivery.controller.ts`) | Filled from `getActorUserId` unless the body sets it |
| Delegation that opens a Run for another Issue (`delivery.managed-delegation-service.ts`) | Uses the same `getActorUserId` |
| Agent session start, update and claim (`agent-session.service.ts`, `ensureActiveRunForSession`) | Uses the same `getActorUserId` |

`getActorUserId` (`http/session-auth.ts`) returns null for a delegated worker credential, and for a service or operator credential that sends no `x-actor-user-id`. The MCP sends that header only when it has a default user and neither a delegation token nor a connect credential. The operator user that `requireInternalKey` stores in `projectsAuth.userId` is not read. An agent session that joins an open Run keeps that Run's creator, including null.

Also:

- An agent-created Issue is attributed only when `creatorActorId` is an Execution ID. The MCP falls back to `mcp-client` when it has no session.
- The created section passes every Execution ID of my Runs into one `in` filter, and all three sections read every match before taking 50. Both grow with history and were not measured.
- An Execution left `queued` or `running` after its worker stopped still counts as current work.

## Follow-up actions

- Set `createdByUserId` on the paths above (delivery and agent session modules, outside this Brief), and decide whether existing Runs are backfilled.
- Run the full API and web typechecks on a host with more free memory before merge.
- Check the page in a browser against real data.
