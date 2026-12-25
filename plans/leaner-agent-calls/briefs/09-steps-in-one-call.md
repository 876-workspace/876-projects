# Steps in one call

## Objective

An agent makes several different changes in one call, and later steps use the records made by earlier ones.

## Scope

- `mcp/src/gateway/write.ts`: `writeInputSchema` (line 72), `handleWrite` (line 300)
- New: `mcp/src/gateway/write-steps.ts`
- `mcp/src/gateway/idempotency.ts`, `mcp/src/request-guard.ts` (time for a batch), `describe.ts`
- `mcp/src/operations/examples` or where `OPERATION_EXAMPLES` is

Read D03 and D04 first.

## Current code

`projects_write` takes one `resource`, one `action` and up to 25 `items`. Each item runs alone through `deps.registry.dispatch`, and the answer has one line per item. A Goal with its Issues and dependencies takes three calls, and the agent copies the ids between them.

## Requirements

### 1. Input

Either `resource`, `action` and `items` as today, or `steps`:

```ts
steps: z.array(z.strictObject({
  /** Name for later steps: letters, digits and _. */
  as: z.string().regex(/^[a-z][a-z0-9_]{0,29}$/).optional(),
  resource: z.string(),
  action: z.string(),
  ref: z.string().optional(),
  input: looseObject('Fields for this action.').optional(),
  /** Run this step once for each entry; at most 25. */
  each: z.array(looseObject('Fields that differ.')).min(1).max(25).optional(),
})).min(1).max(20).optional()
```

Both forms at once, or neither, is an error. A call has at most 40 single writes, counted with `each`.

```json
{ "steps": [
  { "as": "goal", "resource": "goal", "action": "create", "input": { "project": "PROJ", "name": "Faster lists", "description": "…", "summary": "…" } },
  { "as": "work", "resource": "issue", "action": "create", "input": { "project": "PROJ", "goal": "$goal", "type": "task" },
    "each": [ { "title": "Add an index" }, { "title": "Load rows in pages" } ] },
  { "resource": "issue_dependency", "action": "create", "input": { "predecessorIssueId": "$work[0]", "successorIssueId": "$work[1]" } }
] }
```

### 2. Names

- `$goal` is the key or id that the step made: the same value that `idOf` returns today. `$work[1]` is the second entry of an `each`. `$work` for a step with `each` is an error, except as a whole value where a list is expected: then it is the list.
- A name is replaced only when it is the whole text value. `"See $goal"` in a description stays as it is. A text that really starts with `$` is written with `$$`.
- A name must come from an earlier step. Check all names before the first write. An unknown one refuses the whole call.

### 3. Order

1. Look up every operation. Refuse the whole call for an unknown one, one the caller may not use, or a workflow. Nothing was written.
2. Check each step's input against its schema with `deps.registry.validate`, with a placeholder of the right form for names. Report all problems at once, in the form of Phase 6. Nothing was written.
3. Actions in `CONFIRM_ACTIONS` need `confirm: true` for the call.
4. Run the steps in order, one write at a time. The first failure stops the call.
5. Answer.

The records checked by the API can still refuse a later step. This is the case for the answer below.

### 4. Answer

```text
Changed 3 of 4 steps; stopped at step 3.
goal: created faster-lists
work[0]: created PROJ-1400
work[1]: created PROJ-1401
step 3 issue_dependency create: failed: <reason>
Not started: step 4.
To go on, send the remaining steps with these values: …
```

The data: `{ done: [{ step, as?, key }], failed?: { step, error }, remaining?: steps }`, where `remaining` has the names already replaced. It can be sent as it is. Sizes: at most 80 characters per done write, plus the remaining steps.

- With `idempotencyKey`, store the result of each finished write under the key and its position. A repeated call skips these. Check `idempotency.ts`: today it stores whole answers. Its size and time limits stay.
- `dryRun` does points 1 and 2 and writes nothing.
- The time limit is that of a batch with the same number of writes. When it is reached, the answer has the finished steps, as `setCallProgress` does today.

### 5. Help

`projects_describe` for `goal`, `issue` and `issue_comment` shows one example with `steps` where it saves a call: a Goal with Issues, and a comment together with a status.

## Cases

| Call | Result |
| --- | --- |
| Goal, two Issues, dependency | All made, four writes |
| A name from a later step | Refused, nothing written |
| Step 2 names an operation the worker may not use | Refused, nothing written |
| The API refuses the second Issue | Goal and first Issue stay; `remaining` can be sent |
| The same call again with its `idempotencyKey` | Nothing made twice |
| A delete without `confirm` | Refused, nothing written |
| 41 writes | Refused |
| A description with `$goal` inside a sentence | Text unchanged |

## Constraints

- Change only what this Brief names. Do not reformat or move other code.
- Do not commit, push, stash, switch branches or start other agents. The orchestrator commits after a review.
- No compatibility paths and no version fields.
- Follow `.agents/rules/testing.md`. Never weaken a test to make it pass.
- If a line named here has moved, search for the function name. If the function is gone, stop and write that in the report.
- Each write goes through `dispatch` with the caller's own rights. No step can use the rights of another.
- Workflows such as `delegate.start` cannot be steps.

## Out of scope

A transaction over all steps, and conditions.

## Verification

- Each row as a test in `write-steps.test.ts`, and rights in the form of `security.test.ts`.
- The snapshot of the tool surface changes. Explain it in the report. `tools/list` grows by at most 900 characters.
- All gateway tests and the MCP typecheck.

## Deliverables

The code, the tests, a changeset, and `plans/leaner-agent-calls/reports/09-steps-in-one-call.md`.
