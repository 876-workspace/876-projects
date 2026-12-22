# Correct the context call and the record reads

Phase 2 · Issue PROJ-1153 · Also delivers PROJ-1154, 1156, 1164, 1165

## Objective

`projects_context` returns the caller's assignment, reads return the right records, and replies hold only what was asked for.

## Causes found

1. **PROJ-1153, assignment missing.** `handleExecutionContext` (`mcp/src/handlers.ts`, about line 4155) sets `issue: assigned`, which is `null` for a session on the shared no-Issue record (`unplanned`). `executionContextOutputSchema` (`mcp/src/schemas.ts:4267`) declares `issue: issueSchema`, not nullable, and lacks `projectId` and `unplanned`. `withConformingOutput` (`mcp/src/tool-output.ts`) then rejects the whole reply. An orchestrator started without an Issue always hits this.
2. **PROJ-1154, Goal by key.** `handleGoalGet` (`mcp/src/handlers.ts:1992`) passes `parsed.data.goal` to `collectGoalMembers`. The filter needs the id, so a key matches nothing. Use `result.data.id`.
3. **PROJ-1156, Decisions by Run.** `handleDecisionsList` calls `decisions.list(org, run)`, which reaches `listDecisionsByRun` (`apps/api/src/modules/delivery/delivery.repository.ts:2002`) and filters on `runId`. Imported Decisions have `planId` set and `runId: null`. Finalize already reads both (`delivery.run-finalize.ts`, about line 225).
4. **PROJ-1164, large replies.** `buildContext` (`mcp/src/gateway/context.ts`) adds `fleetContext` for every caller that is not a worker, even when `include` narrows the sections. Goal detail returns full member Issue records; one Goal with 42 Issues came to 159,000 characters.
5. **PROJ-1165, Issue search.** `projects_read` advertises `search`, but Issues have no such operation. `issue` with `list` and filter `q` does it.

## Requirements

| Case | Result |
| --- | --- |
| Context, session with no Issue | Assignment section shows the session, its Run and "No Issue yet", plus how to pick one with `projects_session start`; never "Unavailable" |
| Context, session with an Issue, and worker with a Brief | Unchanged content, passes the schema |
| Any output that fails its schema | The error names the failing field paths, never the values, and it is logged |
| Goal by key and by id | Same members, same paging |
| Decisions by Run | The Run's own Decisions plus those of its Plan, each once, with a correct total |
| Context with `include` | Only the named sections. No fleet, quota or fleetContext unless `fleet` is passed |
| Context without `include` | Fleet data once, not as both text and a full snapshot. Keep the total within `MAX_CONTEXT_CHARS`, structured content included |
| Goal get, summary and detail | Member rows hold key, title, status, priority and assignee, 25 at a time with a cursor. Full Issues come from an Issue read |
| `issue` with `search` | Runs the list with `q` from the filter (`q` or `query`). Every other resource without search says which action and filter to use |

1. Compare the other output schemas used by `projects_context` (`context.assignment`, `context.work`, `context.run`, `context.handoff`, `context.guidance`) with what their handlers return for null cases, and fix each mismatch.
2. Fix Decisions by Run in the API service, so the SDK, web app and MCP agree. Check the callers of `listDecisionsByRun` first; finalize must not count a Decision twice.
3. Update the tool snapshot and tool surface budget tests only for intended changes.

## Out of scope

`mcp/src/agent-session-tools.ts`, `apps/api/src/modules/agent-sessions/`, `delivery.run-finalize.ts`, `delivery.plan-import*.ts` and `cli/src/`; other workers edit them.

## Verification

New tests for every row above, all tests in `mcp/src/gateway`, `mcp/src/handlers*.test.ts`, `mcp/src/goal-members.test.ts`, `mcp/src/decisions-tools.test.ts` and the snapshot tests, the API tests for the Decision list, and typechecks of mcp, api and sdk.

## Constraints

- Work only in `/root/wt/proj-repairs-p2` on branch `fix/context-and-record-reads` (already checked out, dependencies installed). Edit and report; the orchestrator commits, pushes and merges.
- Reproduce each defect in a failing test before you change the code.
- Pre-launch: replace wrong code outright. Add no compatibility layers or version fields.
- Leave generated files alone unless the package script regenerates them. Do not start servers, deploy, or call the live service to change data. Do not start other agents.
- Run changed test files with `pnpm --filter <package> exec vitest run <files>`, one command at a time. Packages: `@876/projects-api`, `@876/projects-mcp`, `@876/agent-runtime` (cli), `@876/projects` (sdk). Typecheck each package you changed with `pnpm --filter <package> typecheck`; build the sdk first if types look stale.
- If a test fails, check whether it also fails on `origin/main` and record the result. Never delete or weaken a test to make it pass.
- Finish every item without stopping to ask. If one can't be done, finish the rest and say why in the report.
- Write plain English in text people read: full sentences, no internal nicknames.

## Deliverables

The changes, and `plans/agent-and-fleet-defect-repairs/reports/02-context-and-record-reads.md` with: Summary, Changes (one entry per Issue with cause and fix), Changed files, Verification (table), Deviations, Known limitations.
