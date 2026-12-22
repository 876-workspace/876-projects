# Context call and record reads

## Summary

All five defects are fixed, each reproduced in a failing test first. New tests pass and the three packages typecheck. The full MCP suite and the API delivery tests still have failures (17 and 4), and the same ones happen on an unchanged copy of the branch. The docs check did not run: the delegated credential was refused.

## Changes

- **PROJ-1153, assignment missing.** Cause: the output schema for `context.execution` did not allow a null Issue and did not declare `projectId` or `unplanned`, so the whole reply was rejected. Fix: the schema now declares all three. A session with no Issue shows its id, its Run, "No Issue yet" and how to pick one with `projects_session start`. A schema failure now names the failing field paths, never the values, and is logged.
  - One other mismatch of the same kind: `context.guidance` rejected its own stale fallback, which lacked `compliance.docs`. It now keeps the earlier value.
  - The other context outputs (`context.assignment`, `context.work`, `context.run`, `context.handoff`, `context.docs`, `context.project`) return data already parsed by the schema they declare, so no change was needed.
- **PROJ-1154, Goal by key.** Cause: the member filter was given the key instead of the database id. Fix: it uses the id of the retrieved Goal.
- **PROJ-1156, Decisions by Run.** Cause: the list filtered on `runId` only, and imported Decisions have only `planId`. Fix: a new repository query, `listDecisionsForRun`, returns both, each once. `listDecisionsByRun` is unchanged, so Run finalize does not count a Decision twice.
- **PROJ-1164, large replies.** Causes: fleet data was added to every non-worker reply, the data beside each section was not counted against the limit, and Goal detail returned full Issues. Fixes:
  - The full `fleetContext` snapshot is no longer part of `projects_context`. Fleet data comes from the Fleet and Quota sections only.
  - The Run section no longer ends with a "Machines:" line.
  - The data beside Quota and Fleet is a short summary, not a second copy of the text.
  - In summary view, section data is dropped (largest first, keeping `executionId`) and text trimmed further until the structured reply is within 8,000 characters.
  - Goal get returns member rows (key, title, status, priority, assignee), 25 at a time. `projects_read` accepts `cursor` for the next page, by key or by id.
- **PROJ-1165, Issue search.** Cause: Issues have no `search` operation. Fix: `issue` with `search` runs the list with `q` or `query`, and asks for the text when there is none. Other resources without search name the list action and its filter.

## How it works now

`projects_context` (entry: `mcp/src/gateway/context.ts`) loads the assignment, then only the sections asked for. A fleet revision adds the Fleet section. With no `include`, a caller that is not a worker also gets Fleet and Quota. Summary view then fits the text and the structured reply to the limit separately; detail view is not limited.

`projects_read` (entry: `mcp/src/gateway/read.ts`) turns an Issue search into an Issue list before resolving the operation. For a Goal, the handler reads the Goal, then one page of members by its id.

The API serves a Run's Decision list from the Run's own Decisions and its Plan's, so the SDK, web app and MCP return the same list.

## Changed files

- `apps/api/src/modules/delivery/delivery.repository.ts`: adds `listDecisionsForRun`.
- `apps/api/src/modules/delivery/delivery.plan-service.ts`: the Run Decision list uses it.
- `apps/api/src/modules/delivery/__tests__/delivery.run-decision-list.test.ts`: new.
- `mcp/src/gateway/context.ts`: fleet data once, size fitting.
- `mcp/src/gateway/read.ts`: Issue search, cursor for single-record pages.
- `mcp/src/gateway/resolve.ts`, `mcp/src/gateway/messages.ts`: search guidance text.
- `mcp/src/gateway/projection.ts`: keeps member rows and their cursor in summary view.
- `mcp/src/goal-members.ts`: one page of 25 members.
- `mcp/src/handlers.ts`: Goal get, no-Issue assignment text, no fleet line in the Run context.
- `mcp/src/schemas.ts`, `mcp/src/tool-definitions.ts`: output schemas and the `goal.get` description.
- `mcp/src/tool-output.ts`: failing field paths and logging.
- `mcp/src/guidance-tools.ts`: stale fallback keeps `compliance.docs`.
- Tests: new `mcp/src/gateway/context-assignment.test.ts` and `mcp/src/gateway/record-reads.test.ts`; added cases in `tool-output.test.ts` and `guidance-tools.test.ts`; changed assertions in `gateway/context.test.ts`, `handlers.test.ts` and `handlers.delivery.test.ts` (see Deviations).

## Contracts added or changed

- `context.execution` output: `context.issue` is nullable; `context.projectId` and `context.unplanned` are declared.
- `goal.get` output: `memberIssues` holds `{ key, title, status, priority, assignee }`.
- `projects_context` structured content: no `fleetContext`; `fleet.data` is `{ revision, changed }`; `quota.data` is `{ latestObservedAt, ageSeconds, stale, underTenPercent }`; section `data` may be null in summary view.

## Verification

Tests of the MCP package ran with the `PROJECTS_*`, `CLAUDE*` and `CODEX*` variables of this session removed.

| Check | Result | Observation |
| --- | --- | --- |
| `pnpm --filter @876/projects-mcp exec vitest run` | 17 failed, 1,257 passed | Observed. The same 17 fail on an unchanged copy of the branch |
| Context, guidance, output, handlers, Goal members, Decision tools and snapshot test files | 291 passed, 0 failed (21 files) | Observed |
| `vitest run src/gateway` (mcp) | 5 failed, 208 passed in the last run output | Observed. All 5 are among the 17 above (`describe`, `security`, `session`) |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery` | 4 failed, 1,667 passed, 167 skipped | Observed. The same 4 fail on an unchanged copy |
| Decision list, Decision service and Run finalize tests (api) | 45 passed | Observed |
| `pnpm --filter @876/projects-mcp typecheck` | Passed | Observed |
| `pnpm --filter @876/projects-api typecheck` | Passed | Observed with `NODE_OPTIONS=--max-old-space-size=8192`; it ran out of memory without it |
| `pnpm --filter @876/projects typecheck` | Passed | Observed |
| `eslint` on changed files in mcp and apps/api | 0 errors | Observed. 5 warnings in `schemas.ts` on lines not changed here |
| `git diff --check` | Passed | Observed |
| `docs.check` | Not run | Refused: "project is outside the authorized scope" |
| Live 876 service or web app | Not run | No server was started |

The API tests needed the Prisma client, generated with `pnpm --filter @876/projects-api generate` (ignored by Git).

## Deviations

- Assertions changed where the Brief changes behaviour: no `fleetContext` in `projects_context`, no "Machines:" line in the Run context, "No Issue yet" instead of "No Issue assigned.", and a member cursor after 25 rows instead of 1,000.
- "Keep the total within `MAX_CONTEXT_CHARS`, structured content included" is applied to the text and to the structured content each, not to their sum. A client shows one or the other, and the structured content repeats the section text.
- Files that were already unformatted before this change were not reformatted as a whole. The two new or previously formatted test files were formatted with Prettier.

## Known limitations

- The web Run page and execution timeline read the same Decision list, so they now also show the Plan's Decisions. This is intended but was not viewed in a browser.
- `projects_session` replies and delegation replies still carry `fleetContext`; the Brief covers the context call only.
- A Goal's member rows carry no database id; the cursor is returned beside them.
- `context` and `run` sections of 876 returned "Unavailable" for this delegated worker ("The delegated credential cannot perform this operation" and "This tool has no delegated authority policy"). Not investigated here.

## Follow-up actions

- Orchestrator: review and commit. Run `docs.check` on the changed paths with a credential that may check docs.
- The 17 MCP and 4 API failures that predate this change need an owner.
