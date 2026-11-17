# Look up operations

Lists the resources, actions, and workflows you may use, or returns one action's input schema and an example.

Describing grants no permission. The list is already filtered to what your principal and the organization's features allow. A worker's list is smaller than an orchestrator's (`describe.test.ts`). With goals turned off, `goal` is absent, and `goal.get` is an unknown resource.

## Arguments

From `guidance/tools.json`. Unknown properties are rejected.

- `resource` (string, optional). Omit it to list every resource. Use `workflow` to list workflows.
- `action` (string, optional). With `resource`, returns that action's input schema.

## Result

No arguments. `describe.test.ts` asserts the first line `describe: all`, the header, the footer, a workflows line, and an operator line.

```text
describe: all

Resources you may use (read: projects_read · write: projects_write):
<resource> — <summary> — read: <actions> · write: <actions>
Workflows (projects_workflow): <names>
Operator-only (eight76 CLI): <noun> → <command>
Pass resource and action for an input schema.
```

`describe.test.ts` asserts the header, the footer, that a workflows line and an operator line are present, and that the issue read list matches `get, list, history` and then `write: create, update`. Resource lines are alphabetical. Actions follow get, list, search, history, create, update, link, unlink, transition, delete, then any other action alphabetically. A resource you cannot write has no `write:` part.

The catalog's issue reads sort as `get, list, history, get_brief, get_delivery`. Its issue writes are `create, update`. The summary for `issue` is `A unit of work with acceptance criteria`.

Operator lines are deduplicated. The noun is the resource id with underscores replaced by spaces, and the command is the catalog `cli` string. For `agent_routing` those commands are `eight76 routing show` and `eight76 routing set`. No test asserts that pair of words.

`structuredContent` is `{ resources, workflows, operatorOnly }`.

One resource. `describe.test.ts` asserts this for `run_step`:

```text
describe: run_step

run_step — A phase of a Run
get (read) — 
delete (destructive) — 
```

Each action line is `<action> (<read|write|destructive>) — <summary>`. The summary is the first sentence of the legacy tool description, with tool names removed, at most 110 characters. A sentence that becomes too short is `TODO(guidance): summary for <id>`.

`resource: "workflow"` uses the same shape, with the workflow name in place of the action. There is no `workflow` entry in the resource-summary table, so the heading is `workflow — TODO(guidance): resource summary`. No test asserts that heading.

One action. `describe.test.ts` asserts this frame for `issue.get`, and asserts `Use: projects_write` for `issue.update`:

```text
describe: issue.get

issue.get (read) — <summary>
Use: projects_read
Input (JSON Schema):
<compact schema, $schema key removed>
Example:
none
```

The example is the literal `none` for every operation. `structuredContent.example` is null. `structuredContent.inputSchema.type` is `object`.

## Errors

| Situation | Text |
| --- | --- |
| Unknown resource | `Unknown resource "nothing". Resources you may use: <comma list>.` The list includes `workflow` (`describe.test.ts`). |
| Unknown action | `"issue" has no action "explode". Actions: get` and the other actions (`describe.test.ts`). |
| Unknown workflow | `Unknown workflow "nope". Workflows: <comma list>.` |
| Operator action | Dispatch text containing `is an operator action` (`describe.test.ts` for `agent_routing` `get`). |
| Rejected credential | `You may not describe <resource>` plus the authorization reason and `To ask for access, create an access_request.` When you omit `resource`, the resource word is `operations` (`security.test.ts` asserts the reason sentence). |

A feature that is off is reported as an unknown resource, not as "turned off", because describe only lists allowed operations. Dispatch of a hidden operation is the feature-off sentence in [Handle errors](../errors.md).

## Example

Schema for a workflow (`describe.test.ts`):

```json
{ "resource": "workflow", "action": "docs.check" }
```

The text contains `docs.check (` and `Use: projects_workflow`.

## See also

- [How operations work](../operations.md)
- [Workflows](../workflows.md)
- [Handle errors](../errors.md)
