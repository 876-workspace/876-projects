# Size check

## Objective

One command prints how long the common 876 answers are, and fails when one is longer than its limit.

## Scope

- New: `mcp/src/gateway/limits.ts`, `mcp/src/gateway/sizes.test.ts`
- `mcp/package.json`: the script `check:sizes`

Read `../plan.md`, `../decisions/D01-limits-count-the-data-and-the-text.md` and `mcp/src/gateway/test-support.ts` first.

## Requirements

### 1. Limits

```ts
/** Longest answer in characters, for the text and for the data each (D01). */
export const ANSWER_LIMITS = {
  context: 10_000,
  contextUnchangedFleet: 6_000,
  session: 1_000,
  recordSummary: 6_000,
  listOfTen: 4_000,
  describeAll: 6_000,
  error: 600,
} as const

export function answerSize(result: CallToolResult): { text: number; data: number }
```

`answerSize`: `text` is the sum of the lengths of all text blocks. `data` is the length of `JSON.stringify(result.structuredContent)`, and 0 without one.

### 2. Test

Use the helpers in `test-support.ts`, as `read.test.ts` and `context.test.ts` do. Do not call a real API.

| Case | Fixed data | Limit |
| --- | --- | --- |
| `projects_context` as orchestrator | 12 accounts with 2 windows each, 2 machines, 5 live sessions | `context` |
| The same with the fleet revision of the first answer | The same | `contextUnchangedFleet` |
| `projects_session` start, update, end | One session, the same fleet | `session` |
| Read a Goal | 21 Issues with descriptions of 800 characters | `recordSummary` |
| Read a Run | 117 attempts | `recordSummary` |
| List 10 Issues | Descriptions of 800 characters | `listOfTen` |
| `projects_describe` | All operations | `describeAll` |
| An unknown filter name on `issue` list | | `error` |

- Each case makes the call, prints one line `name  text  data  limit`, and expects both sizes to be at most the limit.
- Some cases are too long today. Mark exactly these with `it.fails`, and write beside each the number of the phase that repairs it: context and unchanged fleet: 3. Goal, Run and describe: 5. Error: 6. Session end: 3. When a case already passes, use `it`.
- `it.fails` turns red when the case starts to pass, so the later phases have to remove it.

### 3. Script

`"check:sizes": "vitest run src/gateway/sizes.test.ts"` in `mcp/package.json`.

## Constraints

- Change only what this Brief names. Do not reformat or move other code.
- Do not commit, push, stash, switch branches or start other agents. The orchestrator commits after a review.
- No compatibility paths and no version fields.
- Follow `.agents/rules/testing.md`. Never weaken a test to make it pass. If an old test expects the long answer, change it and name it in the report.
- If a line named here has moved, search for the function name. If the function is gone, stop and write that in the report.

## Out of scope

Making an answer shorter.

## Verification

- `pnpm --filter @876/projects-mcp check:sizes` passes, and its output has the eight lines.
- `pnpm --filter @876/projects-mcp typecheck`

## Deliverables

The code and `plans/leaner-agent-calls/reports/01-size-check.md`, with the printed table.
