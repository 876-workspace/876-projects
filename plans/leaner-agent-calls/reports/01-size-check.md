# Common answer size check

Status: final. Brief `impbrf_01a2acda0b08727891ff82973e172ebd`. Changes are uncommitted in `/root/wt/lac-01`.

## Summary

Added one size check for the common 876 MCP answers. It prints one line per case with text characters, data characters, and the limit, and fails when either size is over its limit. Six cases are longer than their limits today and are marked `it.fails` with the phase that repairs them. The Run with 117 attempts and the 10-Issue list already fit.

## Changes

- `mcp/src/gateway/limits.ts` defines `ANSWER_LIMITS` from D01 and `answerSize`, which sums text blocks and measures `JSON.stringify(result.structuredContent)`.
- `mcp/src/gateway/sizes.test.ts` covers all eight cases with fixed fixtures and stubbed operator clients. It makes no real API calls.
- `mcp/package.json` adds `check:sizes`.

The session case prints one `session` line with the largest text and data sizes across start, update, and end, while asserting each call separately. The test writes the lines to `process.stdout` because Vitest's agent reporter hides `console.log` from passing tests.

## Changed files

| File                            | Change                                               |
| ------------------------------- | ---------------------------------------------------- |
| `mcp/src/gateway/limits.ts`     | Answer limits and `answerSize`                       |
| `mcp/src/gateway/sizes.test.ts` | Eight size cases, fixtures, output, and limit checks |
| `mcp/package.json`              | `check:sizes` script                                 |

## Verification

| Check                                                                                                 | Result                                                              |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `pnpm --filter @876/projects-mcp check:sizes`                                                         | Passed: 1 file, 2 tests passed, 6 expected failures                 |
| `pnpm --filter @876/projects-mcp typecheck`                                                           | Passed                                                              |
| `pnpm exec prettier --write mcp/src/gateway/limits.ts mcp/src/gateway/sizes.test.ts mcp/package.json` | Passed                                                              |
| `pnpm --filter @876/projects-mcp exec eslint src/gateway/limits.ts src/gateway/sizes.test.ts --fix`   | Passed with 0 errors; reported the existing Pages directory warning |
| `git diff --check`                                                                                    | Passed                                                              |

### Printed answer sizes

```text
context  4667  19657  10000
context unchanged fleet  4202  18722  6000
session  2814  7698  1000
goal  797  6539  6000
run  109  1763  6000
issue list 10  392  3068  4000
describe  10250  14548  6000
error  2393  2696  600
```

## Deviations

- The Brief named Run as a phase 5 failure. With 117 valid Run attempts, the current summary projection keeps only each attempt's `number`, so the answer is 109 text characters and 1,763 data characters, already within `recordSummary` (6,000). The case uses `it`, as the Brief requires for a case that already passes. Phase 5 should leave it as `it`.
- The Brief asked for one printed line for the `projects_session` case, which makes three calls. The line reports the maximum text and data sizes across start, update, and end, and all three calls are asserted against `session` (1,000).
- The 876 MCP transport closed after the initial `projects_context` call. Calls to `projects_describe`, the `execution.report` workflow, and `projects_session` (update and end) returned `Transport closed`. The written report is therefore in this file for the orchestrator to attach.

## Known limitations

- The check uses fixed stubbed fixtures and does not measure a live API response.

## Follow-up actions

- Phase 3 removes `it.fails` from the context, unchanged-fleet, and session cases.
- Phase 5 removes `it.fails` from the Goal and describe cases.
- Phase 6 removes `it.fails` from the error case.
