# Short reads

## Objective

Reading a record returns that record and a short view of what is inside it. Unknown names in `fields` are reported. Plans show their folder.

## Scope

- `mcp/src/gateway/projection.ts`: `pick`, `projectResult`, `selectFields`
- `mcp/src/gateway/read.ts`: where `projectResult` is called
- `mcp/src/gateway/describe.ts`: the answer without a resource
- `mcp/src/handlers.ts`: `handleGoalGet` (line 2009) and the Plan list
- The tests beside these files, and `sizes.test.ts`

Read D02 first.

## Requirements

### 1. Lists inside a record

This applies to a read of one record (`action` `get`) in the summary view, without `fields`.

Current code: `pick` goes two levels deep and keeps every element of every list. `capRecord` limits each element by itself.

After `pick`, walk through the record once. Replace each array of records, at any depth, with:

```ts
type ListedChildren = {
  count: number
  first: { key: string; title?: string; status?: string }[]   // at most 5
  /** The call that lists all of them, when count is above 5 and a list operation exists. */
  more?: string
}
```

- `key` is the first that exists of `key`, `identifier`, `number`, `id`. `title` is `title` or `name`. `status` is `status` or `state`, or its `key` or `name` when it is an object. `labelOf` in this file does this.
- `count` is the length of the array, or the total that stands beside it when there is one (`total`, `totalCount`).
- When the answer has a cursor for this list, as a Goal has for its members, keep the cursor beside it.
- An array of plain values, such as labels, stays, with at most 20 values.
- The envelope is not a list inside a record: `{ goal: {…}, members: […] }` keeps `goal`, and `members` is shortened.

The call in `more` comes from one table in `projection.ts`:

| In | List | Call |
| --- | --- | --- |
| Goal | `issues`, `members` | `projects_read issue list { goal: <key> }` |
| Issue | `children`, `subIssues` | `projects_read issue list { parent: <key> }` |
| Issue | `comments` | `projects_read issue_comment list { issue: <key> }` |
| Run | `steps` | `projects_read run_step list { run: <id> }` |
| Run | `tasks` | `projects_read run_task list { run: <id> }` |
| Plan | `phases` | `projects_read plan_phase list { plan: <id> }` |

Before you add a row, check the operation and its filter with `git grep` in `mcp/src/schemas.ts`, and correct the row where the name differs. A list without a call has no `more`.

With `view: "detail"`, each array of records keeps its first 50 elements, and `truncated: { <path>: <count> }` says what was cut. Check first whether the operation already has its own limit, and leave that alone.

### 2. Unknown names in `fields`

`selectFields` returns what it finds. Change `projectResult` so that it also finds the names that matched nothing:

- A name matched when it exists in the envelope, in a record of the envelope, or in the first element of a list, also when its value is null. A null value is returned as null and is not unknown.
- The answer gets `unknownFields: { name: string; closest?: string }[]`, and a last text line: `Unknown fields: goalKeyX (closest: goalId)`. Use `closestField` from `../lenient.js` with the names of the record.
- An answer without records, such as an empty list, reports nothing.
- When all names are unknown, it is an error with the code `validation/unknown-fields` and up to 15 valid names.

### 3. List of ten records

A list in the summary view returns, per record, at most: `key` or `identifier`, `title` or `name`, `status`, `priority`, `url`, `updatedAt`, and a `summary` of up to 160 characters. Drop `id` when there is a key, and any nested object except the label of a state. Keep `nextCursor`. Do this in one function `listRow`, used for `action` other than `get`.

First look at the operations that keep their own text (`OWN_TEXT_OPERATIONS`) and at resources without key and title. For a record without either, use today's `pick`.

### 4. Describe without a resource

Text and data hold the same list today. The data becomes `{ resources: { <name>: { read: 'get list', write: 'create update' } }, workflows: string[] }`, without the summaries. The text keeps the summaries, cut to 60 characters. `operatorOnly` becomes one line of names in the text.

### 5. Plan folder

An imported Plan has the source reference `plan:<folder>`. Return `folder` with a Plan in `get` and `list`, and null for others. Find where the API makes the Plan's answer (`apps/api/src/modules/plans/`) and the SDK schema, and add the field in both. Add the filter `folder` to the Plan list. The Plan's own slug stays.

## Example

A Goal with 21 Issues:

```json
{
  "goal": {
    "key": "ai-usage-accounting", "name": "AI usage and cost accounting", "status": "open",
    "issues": {
      "count": 21,
      "first": [{ "key": "PROJ-1309", "title": "Deliver the AI usage and cost accounting plan", "status": "todo" }],
      "more": "projects_read issue list { goal: \"ai-usage-accounting\" }"
    }
  }
}
```

The example shows one of the five entries.

## Constraints

- Change only what this Brief names. Do not reformat or move other code.
- Do not commit, push, stash, switch branches or start other agents. The orchestrator commits after a review.
- No compatibility paths and no version fields.
- Follow `.agents/rules/testing.md`. Never weaken a test to make it pass. If an old test expects the long answer, change it and name it in the report.
- If a line named here has moved, search for the function name. If the function is gone, stop and write that in the report.
- `fields` and `view: "detail"` still return a full list where the caller names it.

## Out of scope

Context and errors.

## Verification

- Tests: 0, 5, 6 and 117 children; a nested list; a list of plain values; a null field; a name that is unknown in every record; all names unknown; an empty list; a list row with a state object; a Plan with and without a folder.
- Remove `it.fails` from the cases of phase 5 in `sizes.test.ts`.
- `vitest run src/gateway/read.test.ts src/gateway/describe.test.ts src/gateway/sizes.test.ts` in `mcp`, the Plan tests in the API, and the typecheck of `mcp`, `sdk` and the API.

## Deliverables

The code, the tests, a changeset, and `plans/leaner-agent-calls/reports/05-short-reads.md` with the sizes before and after.
