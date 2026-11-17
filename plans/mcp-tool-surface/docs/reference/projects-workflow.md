# Run a workflow

Runs one named multi-step operation.

Examples named on the tool are `delegate.start`, `docs.check`, `docs.write`, `execution.report`, and `plan.import`. `projects_describe` with `resource: "workflow"` lists them. `dryRun` previews what would change.

The 27 names and three full examples are in [Workflows](../workflows.md).

## Arguments

From `guidance/tools.json`. Unknown properties are rejected.

- `name` (string, required). Workflow name, such as `docs.check`.
- `input` (object, optional). Fields for that workflow. See `projects_describe`.
- `dryRun` (boolean, optional). Preview without changing anything.
- `idempotencyKey` (string, optional). Repeat the same key, name, and input to retry without running twice.
- `confirm` (boolean, optional). Required for `delegate.cancel`, `plan.supersede`, `run.complete`, and `execution.report_promote`.

## Result

The first line is `<name>: done`, `started`, `previewed`, or `failed`.

| Outcome | First line |
| --- | --- |
| `docs.check` succeeds | `docs.check: done` (`workflow.test.ts` and `flow.test.ts`) |
| `execution.report` succeeds | `execution.report: done` |
| `delegate.start` succeeds | `delegate.start: started` |
| `dryRun` succeeds | `docs.check: previewed` or `docs.init: previewed` |
| Unknown name or confirm missing | `<name>: failed` |

`delegate.start: started` is what `handleWorkflow` writes. No test asserts that string.

The body after the blank line is the operation's own result. `workflow.test.ts` asserts that the `docs.check` and `execution.report` bodies equal a direct call of the same operation.

A dry run of `docs.init` calls the handler with `dryRun: true` and the text contains `docs.init: previewed` and `Dry run: nothing was written.` A dry run of `docs.check`, which has no `dryRun` or `preview` field, does not call the handler. The text starts `docs.check: previewed`, contains `Dry run: nothing was written.`, and contains `"paths":["file.ts"]`.

An idempotency repeat of `docs.write` with key `k1` and `input: { "units": [] }` calls the handler once. The first result is `docs.write: done` then `written` in the test double. The repeat contains `Already applied with this idempotencyKey; returning the earlier result.`

The store matches [Change records](projects-write.md): this process, one hour, 500 entries, and dry runs are not stored.

## Errors

| Situation | Text |
| --- | --- |
| Unknown name, including a read such as `issue.get` | `nothing.here: failed` then `Unknown workflow "nothing.here". Workflows: <comma list>.` The list contains `docs.check` (`workflow.test.ts`). |
| Confirm required | `delegate.cancel cannot be undone. Repeat the call with confirm: true if that is intended.` The resource and action are the two parts of the name. The handler is not called. The same sentence is asserted for `plan.supersede`, `run.complete`, and `execution.report_promote`. |
| Invalid dry-run input | `docs.check` with `input: { "paths": 5 }` is an error and the handler is not called. |
| Not allowed | The body is rewritten to `You may not <action> <resource>: <reason>. To ask for access, create an access_request.` |

## Example

```json
{
  "name": "docs.check",
  "input": { "project": "prj_1", "paths": ["file.ts"] }
}
```

First line: `docs.check: done`.

## See also

- [Workflows](../workflows.md)
- [Look up operations](projects-describe.md)
- [Handle errors](../errors.md)
