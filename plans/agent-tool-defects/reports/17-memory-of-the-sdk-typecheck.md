# Memory of the SDK typecheck

## Summary

Updated the SDK `typecheck` script to run the existing TypeScript compiler through Node with a 4,096 MB old-space heap limit. The script now works in every shell, including Windows, and the scoped typecheck passed in 104.170 seconds.

## Changes

- Changed `scripts.typecheck` in `sdk/package.json` from `tsc --noEmit` to `node --max-old-space-size=4096 node_modules/typescript/bin/tsc --noEmit`.
- Confirmed `sdk/node_modules/typescript/bin/tsc` exists before running the script.
- Read `plans/agent-tool-defects/guidance/worker-rules.md` before editing.
- Changed no other script and no `tsconfig`.

## Changed files

- `sdk/package.json`: raises the SDK typecheck heap limit to 4,096 MB without changing the compiler or its arguments.

## Verification

Ran from `/root/wt/pd-cli`.

| Check | Observed |
| --- | --- |
| `pnpm --filter @876/projects typecheck` | observed: passed (exit 0); real 104.170 s, user 116.716 s, sys 4.806 s. The script executed `node --max-old-space-size=4096 node_modules/typescript/bin/tsc --noEmit`. |

Tests were not run because the Brief specifies none and says to run the script.

876 workflows:

- observed: native 876 MCP tools were unavailable in this worker harness. The initial `projects_context` calls timed out at the default 12-second MCP timeout; retrying the local stdio MCP server with `PROJECTS_MCP_TOOL_TIMEOUT_MS=60000` succeeded and recorded this worker on the Brief.

## Deviations

None.

## Known limitations

- No formatter, lint, build, test suite, or additional typecheck was run because the Brief named only `pnpm --filter @876/projects typecheck`.

## Follow-up actions

None for this Brief.
