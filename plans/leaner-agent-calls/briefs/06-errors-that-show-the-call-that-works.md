# Errors that show the call that works

## Objective

After a refused call, the agent can copy the right one from the answer. An error has at most 600 characters.

## Scope

- `mcp/src/operations/registry.ts`: `validateOperation` (line 163)
- `mcp/src/lenient.ts`: `unknownFieldMessage` (line 275), `closestField` (line 24)
- `mcp/src/gateway/resolve.ts`: `resolveOperation`; `mcp/src/gateway/messages.ts`
- `mcp/src/gateway/read.ts`: `handleRead`
- `mcp/src/handlers.ts`: `handleGoalsList` (line 1966)
- New: `mcp/src/gateway/corrections.ts`
- The tests beside these files, and `sizes.test.ts`

Read D03 first. It decides what may be corrected.

## Current code

- The first invalid call of an operation answers with all allowed fields and then `Input schema:` and the whole JSON schema. One wrong name on `issue` list gave 2,688 characters.
- An unknown action lists the actions, without an example.
- `handleGoalsList` refuses `q` without a project, although the description says "omit for org-wide".

## Requirements

### 1. Shape of an error

```text
<What is wrong, one line per problem, at most 5>
Try: projects_read {"resource":"issue","action":"list","filter":{"q":"usage"}}
```

The data is `{ error: { code, message, try?: { tool, arguments } } }`, where `try` is the same call as an object.

- Remove `Input schema:` and `compactInputSchema` from errors. When no corrected call can be made, the last line is `Shape: projects_describe {"resource":"…","action":"…"}`.
- A list of allowed names has at most 12, the closest first, then `and 9 more`.
- Values that the agent sent are cut to 80 characters in `try`, with `…`. A value under a name that contains `secret`, `token`, `key` with a value longer than 20 characters, or `password` is written as `<value>`.

### 2. The corrected call

`correctedCall(tool, args, problems)` in `corrections.ts` is a pure function. It starts from what was sent and changes only this:

| Problem | Change |
| --- | --- |
| Unknown name with one near match (`closestField`) | Renamed |
| Unknown name without one | Removed, for reads only. For a write there is no `try` for this problem |
| Unknown action with one meaning (table below) | Replaced |
| Text where a number or a list is needed, and it converts | Converted |
| Required name missing | Added with the value `<name>` |

It then checks the result against the operation's schema. When it still fails for another reason than a `<name>` value, there is no `try`.

### 3. Reads that run anyway

Only for `projects_read`. The first line of the answer says what was changed: `Read as issue list with q. `

| Sent | Run as |
| --- | --- |
| Action `search` on a resource without it whose `list` takes `q` | `list`; a filter `query`, `text` or `search` becomes `q` |
| Action `find` or `query` | The same |
| Action `read`, `show` or `retrieve` | `get` |
| A filter name with exactly one near match | The match |
| `limit` inside `filter` | The outer `limit` when there is none, at most 50 |
| A resource in the plural, such as `issues` | The singular, when it exists |

When two rows could apply to one name, or two names lead to the same one, nothing runs, and the error shows the choices. A real operation always wins over the table: check `deps.registry.get` first.

Permissions are checked on the operation that runs, as for a direct call.

### 4. Goal search across projects

`handleGoalsList`: remove the refusal. Without a project, and with a grant that is not bound to one, pass `q` to `client.goals.listAll` for the organization. Check in `apps/api/src/modules/` that the route for all Goals accepts `q` and filters by the projects that the caller may read. If it does not accept `q`, add it there, with the same filter for access that the route has without `q`, and a test with a project that the caller may not read.

### 5. Unknown type

When `type` or `typeKey` of an Issue does not exist, the error lists the types of the workspace, and for `documentation`, `testing`, `refactor` and `research` says: `Use type "task" with workKind "documentation"`. Look up the valid `workKind` values in `mcp/src/schemas.ts`; `research` is `investigation`.

## Cases

| Call | Answer |
| --- | --- |
| `issue`, `search`, `{ q: "usage" }` | Runs as a list |
| `issue`, `list`, `{ query: "usage" }` | Runs with `q` |
| `goal`, `list`, `{ q: "usage" }` | Goals of all readable projects |
| `issue`, `list`, `{ colour: "red" }` | Error; `try` without `colour` |
| `issue`, `update`, `{ statsu: "done" }` | Error; `try` with `status`; nothing written |
| `issue`, `update`, `{ colour: "red" }` | Error without `try`, with the shape line |
| `issue`, `create`, without a title | Error; `try` with `"title":"<title>"` |
| `issue`, `create`, `{ type: "documentation" }` | Error that names `task` and `workKind` |
| `banana`, `list` | Error with the 12 closest resources |
| An operation that the caller may not use | The refusal of today, and no `try` |

## Constraints

- Change only what this Brief names. Do not reformat or move other code.
- Do not commit, push, stash, switch branches or start other agents. The orchestrator commits after a review.
- No compatibility paths and no version fields.
- Follow `.agents/rules/testing.md`. Never weaken a test to make it pass. If an old test expects the long answer, change it and name it in the report.
- If a line named here has moved, search for the function name. If the function is gone, stop and write that in the report.
- A write is never changed and then run.
- An error never says whether a record exists that the caller may not see.

## Out of scope

The text of the record checks for headings and titles.

## Verification

- Each row of the cases as a test. One loop over all operations: an unknown name gives an error of at most 600 characters.
- Update `security.test.ts` only where it checks the old wording. Name each change in the report.
- Remove `it.fails` from the case of phase 6 in `sizes.test.ts`.
- All tests in `mcp/src/gateway` and `mcp/src/operations`, `mcp/src/lenient*.test.ts`, the Goal tests of the API when you change it, and the typecheck.

## Deliverables

The code, the tests, a changeset, and `plans/leaner-agent-calls/reports/06-errors-that-show-the-call-that-works.md`.
