# Workers named in the refusal to end a session report

## Summary

`session.end` now names each unfinished worker when the API refuses with `agent-sessions/unfinished-children`. The text lists each worker's id, outcome and report title, caps the worker lines at 20 with an `and N more` line, then shows the instruction and JSON example for acknowledgements. The same acknowledgements appear in `structuredContent.suggestedAcknowledgements`. Another error, or `details` of another shape, answers as before.

## Changes

- `mcp/src/agent-session-tools.ts`: added `unfinishedChildrenDetailsSchema`, a Zod schema for `details.children`, and `unfinishedChildrenRefusal`. When a session operation fails with `agent-sessions/unfinished-children`, the refusal keeps the same error code and appends one line per worker, `<id> <outcome or "still open"> <report title, or "no report">`, for at most 20 workers, then `and N more` when there are more. After the lines it adds `Send the end again with acknowledgements` and the JSON `{"acknowledgements":[...]}` holding every `childId` with the reason `reviewed`. The same array is on `structuredContent.suggestedAcknowledgements`. When the error code is different or `details` fails the schema, the handler falls back to `toolError(r.error)` unchanged.
- `mcp/src/agent-session-tools.test.ts`: added regression tests for two workers (both named in the text, both in the suggestion), 25 workers (20 lines, `and 5 more`, all 25 in the suggestion), another error unchanged, and malformed `details` answering as before.

## How it works now

The `session.end` operation calls `client.agentSessions.end`. When the API answers with `agent-sessions/unfinished-children`, `unfinishedChildrenRefusal` validates `details.children` against `unfinishedChildrenDetailsSchema`. A valid shape yields one line per worker with the id, the outcome (or `still open` when absent) and the report title (or `no report` when absent). Up to 20 worker lines are shown; more children add an `and N more` line. The message then says `Send the end again with acknowledgements` and shows the JSON body containing an acknowledgement for every child with reason `reviewed`. The same array is attached as `structuredContent.suggestedAcknowledgements`. Other error codes and `details` of another shape return `toolError(r.error)` as before.

## Changed files

- `mcp/src/agent-session-tools.ts`
- `mcp/src/agent-session-tools.test.ts`
- `plans/agent-tool-defects/reports/09-workers-named-in-the-refusal-to-end.md` (this report)

## Verification

| Check | Observed |
| --- | --- |
| `pnpm --filter @876/projects-mcp exec vitest run src/agent-session-tools --maxWorkers=2` before the implementation (new tests added) | Observed: exit 1 — 1 file, 3 failed and 42 passed (45). The two new unfinished-children tests failed because the refusal was not formatted; the third failure was an initial exact-text assertion that did not account for the test environment's live-guidance notice, fixed before implementation. |
| `pnpm --filter @876/projects-mcp exec vitest run src/agent-session-tools --maxWorkers=2` after the implementation | Observed: exit 0 — 1 file, 45 passed (45), 86.42 s. |

Typecheck, lint, Prettier, full test suite and build were not run: the Brief names only the Vitest command, and the worker rules forbid full suites and builds.

## Deviations

- Added a fourth regression test for requirement 4 (malformed `details` answers as today) beyond the three tests listed in the Brief.
- `suggestedAcknowledgements` is placed at the top level of `structuredContent`, beside `error`.

## Documentation

No page was published. `projects_context` listed no existing page for `mcp/src/agent-session-tools.ts`, and the predicted docs impact was informational; this change only enriches an existing refusal and does not change the module's responsibility.

## Follow-up actions

- Orchestrator: review the uncommitted changes and commit them with this report.
- Orchestrator: run the plan's lane typecheck and remaining lane checks before merge.

## Known limitations

None.
