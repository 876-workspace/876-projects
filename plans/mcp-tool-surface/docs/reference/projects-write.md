# Change records

Creates, updates, links, or deletes 876 records.

Send up to 25 items of one resource and one action. Each item is checked and reported on its own. Deletes and other irreversible actions need `confirm: true`. Get the input shape from `projects_describe`.

## Arguments

From `guidance/tools.json`. Unknown properties are rejected.

- `resource` (string, required). Record kind, for example `issue`, `issue_comment`, `decision`, `run_step`, `brief`, or `verification`.
- `action` (string, required). For example `create`, `update`, `link`, `unlink`, or `delete`.
- `items` (array, required, 1 to 25). Each item:
  - `ref` (string, optional). Target key or id. Omit it for create. On any other action the server copies `ref` into the operation's ref field.
  - `input` (object, required). Fields for this action.
  - `expectedRevision` (integer, optional). Fail if the record changed since this revision. Sent only when the operation's schema has `expectedRevision`.
- `idempotencyKey` (string, optional). Repeat the same key, resource, action, and items to retry without writing twice.
- `dryRun` (boolean, optional). Validate and show the result without writing, unless the operation has its own `dryRun` or `preview` field. Then that field is set and the handler runs.
- `confirm` (boolean, optional). Required for an action named `delete`, `unlink`, `supersede`, `mark_duplicate`, `cancel`, or `complete`.

## Result

One successful item. `write.test.ts` asserts that the first line matches `issue.update: <token> updated`. The verb is `created`, `updated`, `deleted`, `linked`, or `done` when the action is none of those four. The token is the id found on the result, or the ref, or `new`.

A batch (`write.test.ts`, three issue updates, the second failing):

```text
issue.update: 2 of 3 succeeded

2 of 3 succeeded.
0 PROJ-1: ok
1 PROJ-2: failed:
2 PROJ-3: ok
```

The test asserts the first line and that those three prefixes occur. An ok line appends the id when the result has one. `structuredContent.results` is `[true, false, true]` for `ok` on that call.

A dry run of one valid issue update (`write.test.ts`):

```text
issue.update: 1 of 1 succeeded (dry run)
```

The body contains `Dry run: nothing was written.` and `"priority":"high"`. The handler is not called when the operation has no `dryRun` or `preview` field. `issue_plan.update` does have `dryRun`. The test asserts the handler is called with `{ "issue": "PROJ-1", "dryRun": true }`.

`expectedRevision: 4` on `issue.update` is forwarded (`write.test.ts`). The same field on `issue_comment.create` fails the item with `This operation does not check revisions; send the item without expectedRevision.`

Repeating this call does not call the handler again (`write.test.ts`):

```json
{
  "resource": "issue",
  "action": "update",
  "idempotencyKey": "key-1",
  "items": [{ "ref": "PROJ-1", "input": { "priority": "high" } }]
}
```

The repeat contains `Already applied with this idempotencyKey; returning the earlier result.` The same key with different items is a different call. The store is this MCP process only, for one hour, and it keeps at most 500 results. A dry run is not stored.

## Errors

| Situation | What you get |
| --- | --- |
| Irreversible action without `confirm: true` | `acceptance_criteria.delete cannot be undone. Repeat the call with confirm: true if that is intended.` Nothing is written (`write.test.ts`). |
| More than 25 items | `Send at most 25 items per call.` |
| One item not allowed | That line contains `You may not update issue for CONSOLE-12` and `To ask for access, create an access_request.` Other items still run (`write.test.ts`). |
| Unknown resource or action | The same sentences as [Read records](projects-read.md). The first line is `<resource>.<action>: 0 of <n> succeeded`. |
| Operator command | The body contains `is an operator action`. |
| Invalid item on a dry run | The call is an error and the handler is not called (`write.test.ts`, `priority: "sideways"`). |

A batch is `isError` when every item fails. One failure does not discard the items that succeeded.

## Example

Update one issue (`flow.test.ts`):

```json
{
  "resource": "issue",
  "action": "update",
  "items": [
    { "ref": "PROJ-1", "input": { "status": "in_review" } }
  ]
}
```

Delete a criterion only when you mean it (`write.test.ts`):

```json
{
  "resource": "acceptance_criteria",
  "action": "delete",
  "confirm": true,
  "items": [{ "ref": "ac_1", "input": {} }]
}
```

The operation is called as `{ "criterion": "ac_1" }`. The first line is `acceptance_criteria.delete: ac_1 deleted`.

## See also

- [How operations work](../operations.md)
- [Look up operations](projects-describe.md)
- [Handle errors](../errors.md)
