---
brief: 02c-model-guidance-mcp
status: complete
result: Model guidance target lines and descriptions are registered in the MCP, and workers receive model guidance by forwarding executionId in brief_context.
worker:
  harness: agy
  account: agy2
  model: gemini-3.8-flash-high
  effort: high
started: 2026-11-09T17:26:09Z
ended: 2026-11-09T17:38:30Z
attempt: 1
---

# Phase 2c report: Model guidance in the MCP

## Outcome

Complete. The MCP tool descriptions for `guidance_resolve` and `brief_context` were updated to the exact text from `guidance/tools.md`. The `guidance_resolve` handler now appends target guidance lines formatted per `runtime-text.md` via the exported `targetLines` helper. In `handleBriefContext`, the joined execution id is declared and forwarded as `{ executionId }` to `client.delivery.briefs.context`, falling back to `{}` when the join fails. Unit tests cover all line formats and tool descriptions, passing the full vitest suite and clean TypeScript typecheck.

## Changes

| Path                                | Change                                                                                                                          |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `mcp/src/guidance-tools.ts`         | Exported `targetLines` helper, updated `guidance_resolve` description, and appended target lines to text result.                |
| `mcp/src/tool-definitions.ts`       | Replaced `brief_context` description with exact string from `guidance/tools.md`.                                                |
| `mcp/src/handlers.ts`               | Declared `executionId` before join attempt in `handleBriefContext` and forwarded `{ executionId }` or `{}` to `briefs.context`. |
| `mcp/src/guidance-tools.test.ts`    | Added tests for `targetLines`, `guidance_resolve` target line output, and tool description parity.                              |
| `mcp/src/handlers.delivery.test.ts` | Added assertions and dedicated test verifying `briefs.context` invocation parameters.                                           |

## Contracts added or changed

- `guidance_resolve` MCP tool: description updated per `guidance/tools.md` §`guidance_resolve`; output text appends `Target {harness}/{model}: ...` lines per candidate target.
- `brief_context` MCP tool: description updated per `guidance/tools.md` §`brief_context`.
- Exported helper function `targetLines(targets?: readonly GuidanceTargetResult[] | null): string[]` in `mcp/src/guidance-tools.ts`.
- `handleBriefContext`: passes `{ executionId?: string }` options to `client.delivery.briefs.context`.

## Decisions taken and deviations

none

## Verification

| Command                                                                                                                                                                 | Result         | Observed / not run / could not run here |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- | --------------------------------------- |
| `pnpm --filter @876/projects-mcp exec vitest run src/guidance-tools.test.ts src/handlers.delivery.test.ts`                                                              | 54 passed (54) | Observed                                |
| `cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit`                                         | Clean (code 0) | Observed                                |
| `pnpm exec eslint mcp/src/guidance-tools.ts mcp/src/guidance-tools.test.ts mcp/src/tool-definitions.ts mcp/src/handlers.ts mcp/src/handlers.delivery.test.ts`           | Clean (code 0) | Observed                                |
| `pnpm exec prettier --write mcp/src/guidance-tools.ts mcp/src/guidance-tools.test.ts mcp/src/tool-definitions.ts mcp/src/handlers.ts mcp/src/handlers.delivery.test.ts` | Clean (code 0) | Observed                                |

## Out-of-scope edits

none

## Not done

none

## Notes for the orchestrator

`targetLines` is exported from `mcp/src/guidance-tools.ts` and can be reused if other MCP modules or tests need formatted target summary lines.

## Gemini review

### Findings

1. **Optional chaining in test assertions (`guidance-tools.test.ts`)**: `expect(guidanceResolveTool?.description).toBe(...)` and `expect(briefContextTool?.description).toBe(...)` used optional chaining (`?.`) on `tools.find()` results, which could allow a missing tool to fail with an undefined property mismatch rather than explicitly asserting definition.
2. **Optional chaining in helper (`guidance-tools.ts`)**: `targetLines` used `if (!targets?.length) return []` rather than an explicit null/undefined check `if (!targets || targets.length === 0) return []`.
3. **Leaked mutable session state across test cases (`handlers.delivery.test.ts`)**: The unit test for `handleBriefContext` join success set `currentSession = 'agex_custom_joined'` and neither reset it before the subsequent failure case nor cleared it in a `finally` block, contaminating subsequent handler executions with the previously adopted session.
4. **Weak mock assertion without parameter verification (`handlers.delivery.test.ts`)**: `expect(attemptSpy).toHaveBeenCalled()` did not verify that `briefs.attempt` was called with the expected organization, brief, and clean session parameters (`toHaveBeenCalledWith`).
5. **Missing verification of forwarded arguments in resolver test (`guidance-tools.test.ts`)**: `guidance_resolve` tool test verified formatted output against a canned mock response, but did not assert that `model` and `targets` supplied to the tool were properly parsed and forwarded in the underlying `fetchMock` payload.
6. **Incomplete failure branch coverage (`handlers.delivery.test.ts`)**: `handleBriefContext` was tested only for `attempt` returning an error object, omitting the exception rejection branch (`mockRejectedValueOnce`) caught by `try/catch`.

### Fixes

1. Replaced `?.` with explicit `expect(tool).toBeDefined()` assertions and non-null property assertions in `guidance-tools.test.ts`.
2. Changed `targetLines` null check in `guidance-tools.ts` to `if (!targets || targets.length === 0) return []`.
3. Added session resets (`setCurrentSession(undefined)`) and wrapped `handlers.delivery.test.ts` in a `try/finally` block to guarantee state cleanup.
4. Strengthened `attemptSpy` assertions in `handlers.delivery.test.ts` to `toHaveBeenCalledWith('org_test_123', 'impbrf_1', { sessionId: undefined })`.
5. Added verification in `guidance-tools.test.ts` ensuring `model` and `targets` are parsed and forwarded to the API request payload, and verified combined output containing settingsLine, cardLines, and targetLines.
6. Added a rejection test case (`mockRejectedValueOnce`) in `handlers.delivery.test.ts` to verify exception handling and `{}` options fallback when `attempt` throws.

## Orchestrator review (attempt 1)

Verdict: accepted
### Findings
none blocking; the earlier Gemini pass fixed test-quality nits (optional chaining in assertions, leaked session state, weak mock assertions, missing failure branch).
Checks: `pnpm exec vitest run` (mcp) — 73 files, 683 passed — observed; `pnpm exec tsc --noEmit` (mcp) — clean — observed; target lines and descriptions compared with `guidance/runtime-text.md` and `tools.md` — equal
