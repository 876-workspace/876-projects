# Key as a field of an Issue report

## Summary

Issue reads now map an exact `fields: ["key"]` request to `identifier`. A list of Issues returns each Issue's identifier and no nested `type`, `state` or `goal` keys. Dotted names such as `state.key` and `key` for every other resource remain unchanged.

## Changes

- `mcp/src/gateway/projection.ts`: `projectResult` obtains the resource from `projection.record ?? projection.rows` and maps exact `key` to `identifier` for `issue` reads before `unknownFields` and `selectFields` run.
- `mcp/src/gateway/read.ts`: unchanged; it already passes `op.resource` through `record` or `rows`.
- `mcp/src/gateway/read.test.ts`: added regression tests for Issue list `key`, dotted `state.key`, and Goal `key`.

## How it works now

`handleRead` already records the operation's resource as `record` for gets and `rows` for lists. `projectResult` takes that resource and, when it is `issue`, rewrites each exact `key` field to `identifier` before validating unknown fields and selecting values. Dotted fields and all other resources keep their original names.

## Changed files

- `mcp/src/gateway/projection.ts`
- `mcp/src/gateway/read.test.ts`
- `plans/agent-tool-defects/reports/06-key-as-a-field-of-an-issue.md` (this report)

## Verification

| Check | Result |
| --- | --- |
| `pnpm --filter @876/projects-mcp exec vitest run src/gateway/projection src/gateway/read --maxWorkers=2` before the fix | Observed: failed as expected, 1 failed and 35 passed. The new Issue-key regression returned nested `type`, `state` and `goal` keys instead of identifiers. |
| Same command after the fix | Observed: passed, 1 file and 36 tests. |
| 876 `docs.check` workflow for `mcp/src/gateway/projection.ts` and `mcp/src/gateway/read.test.ts` | Could not run here: refused with `auth/forbidden-capability`, `project is outside the authorized scope` (missing `documentation.read`). |
| Typecheck, lint, full test suite | Not run: the Brief named only the targeted Vitest command. |

## Deviations

- `mcp/src/gateway/read.ts` did not need a change because it already passes the operation resource as `record` (get) or `rows` (list).
- The harness did not attach the 876 MCP tools, so `projects_context`, `projects_session`, and workflow calls were made through the registered stdio server. `projects_context` timed out once and succeeded on retry; a later context read also timed out.
- `docs.check` could not record a decision because this worker lacks `documentation.read`. Projects MCP showed no existing page for the changed code; this change corrects an existing field alias and does not change the module's responsibility.

## Documentation

No page was published. `docs.check` could not run here because this worker lacks `documentation.read`; the Projects MCP module had no existing page for these paths.

## Follow-up actions

- Orchestrator: review the uncommitted changes and commit them with this report.
- Orchestrator: record docs impact for these paths if the Run requires it, since the worker could not call `docs.check`.

## Known limitations

None.
