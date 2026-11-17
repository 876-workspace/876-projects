# Read records

Reads 876 records of any kind.

Pass refs to get several records at once, or a filter to list or search. `projects_describe` lists the resources, actions, and filters you may use.

## Arguments

From `guidance/tools.json`. Unknown properties are rejected.

- `resource` (string, required). Record kind, for example `issue`, `goal`, `plan`, `decision`, `run`, `brief`, `execution_report`, `guidance`, or `release`.
- `action` (string, optional). `get` (default), `list`, `search`, or `history`. The published schema lists those four. The handler also accepts another read action, such as `get_brief`, when that operation exists.
- `refs` (array of string, optional, at most 25). Keys, ids, or slugs, for example `PROJ-12` or `projects/process`.
- `filter` (object, optional). List or search filters. The fields are the operation's input. See `projects_describe`.
- `fields` (array of string, optional). Dot paths to keep. See [How operations work](../operations.md).
- `view` (string, optional). `summary` (default) or `detail`.
- `cursor` (string, optional). Continue a list. The server writes this onto the operation field `cursor`, `startingAfter`, or `starting_after`, whichever that operation has.
- `limit` (integer, optional). From 1 to 50. Default 10 for `list`, `search`, and `history`. A `get` without `limit` does not add one.

## Result

One ref:

```text
issue.get: PROJ-1
```

Several refs use the count of refs that succeeded:

```text
issue.get: 2 record(s)
```

`read.test.ts` asserts that line for `refs: ["PROJ-1", "PROJ-2"]`, asserts that `PROJ-1` appears before `PROJ-2`, and asserts `structuredContent.records` in that order. Each record is `{ "ref", "ok": true, "data" }` or `{ "ref", "ok": false, "error" }`.

A list starts `issue.list: 2 record(s)` when two issues are returned (`read.test.ts`, `limit: 2`, `filter: { "status": "todo" }`). Summary text contains `PROJ-1 — Title of PROJ-1`. The record line is `{key or identifier or id} — {title or name} ({status or state})` when those fields exist.

`view: "detail"` returns the operation result unchanged. `fields` keeps only those dot paths. For the issue fixture, `fields: ["issue.title"]` yields text that contains `issue: {"title":"Fix workspace detail 404s"}` and `structuredContent` `{ "issue": { "title": "Fix workspace detail 404s" } }` (`read.test.ts`).

When the operation result has no structured object, summary text longer than 1,500 characters is cut and ends with `… (view: "detail" for more)`. Notice and guidance lines that the wrappers appended stay after the projected text (`read.test.ts`).

A list whose payload has `has_more` or `hasMore` true, and whose last array item has a string `id`, adds `nextCursor` to `structuredContent` on the summary view. TODO(verify): no test asserts the cursor value.

Refs run at most five at a time. More than 25 refs returns `Send at most 25 items per call.` (`read.test.ts`).

## Errors

| Situation | What you get |
| --- | --- |
| Unknown resource | `Unknown resource "nothing". Resources you may use: <comma list>.` The first line uses `0 record(s)`. |
| Unknown action | `"workspace" has no action "list". Actions: get.` (`read.test.ts`). |
| Wrong tool | `docs.check is a workflow operation; call projects_workflow instead.` Also asserted for `issue.create` (call `projects_write`) and `context.assignment` (call `projects_context`). |
| Operator command | The body contains `is an operator action` (`read.test.ts` for `agent_routing` `get`). |
| Missing or forbidden ref | `issue.get: PROJ-9` then `PROJ-9: not found.` Both cases use that text (`read.test.ts`). |
| No ref field on the operation | `This operation takes no refs; put identifiers in filter or input.` No test asserts this sentence. |

The first line is still present. `isError` is true for these refusals. A batch of refs is an error only when every ref fails.

## Example

List the first two todo issues (`read.test.ts`):

```json
{
  "resource": "issue",
  "action": "list",
  "filter": { "status": "todo" },
  "limit": 2
}
```

The operation is called with `{ "status": "todo", "limit": 2 }`. A later call with no limit is called with `{ "limit": 10 }`.

## See also

- [How operations work](../operations.md)
- [Change records](projects-write.md)
- [Look up operations](projects-describe.md)
- [Handle errors](../errors.md)
