# Track session

Starts, updates, or ends your work session.

Launchers and hooks usually start and end it for you. Update at meaningful progress, not as a heartbeat. End with outcome, summary, and changed paths.

Do not call `start` when `projects_context` already shows a session for you.

## Arguments

From `guidance/tools.json`. Unknown properties are rejected. `action` is required. Fields that belong to another action are refused before the operation runs.

- `action` (string, required). `start`, `update`, or `end`.
- `title` (string, optional). Short description of the work, without issue keys. Allowed on `start` and `update`.
- `role` (string, optional). `agent` or `orchestrator`. Allowed on `start` and `update`. On `start` it is also stored for this process and selects orchestrator guidance in `projects_context`.
- `issue` (string, optional). On `start`: the Issue you work on.
- `stage` (string, optional). `planning`, `implementing`, `verifying`, `reviewing`, `blocked`, or `waiting`. Allowed on `start` and `update`.
- `tasks` (array, optional, at most 50). Your whole plan. Keep one task `in_progress`. Each task has `title` (string, required), `status` (`pending`, `in_progress`, `done`, or `skipped`, required), `issueId` (string, optional), and `workerExecutionIds` (array of string, optional). On `start`, only the titles are sent, as `plan`. On `update`, the tasks are sent as `tasks`.
- `note` (string, optional). On `update`. Work state only.
- `outcome` (string, optional). On `end`. `completed`, `failed`, `cancelled`, or `handed_off`.
- `summary` (string, optional). On `end`.
- `changedPaths` (array of string, optional). On `end`.
- `acknowledgements` (array, optional). On `end`. Each item is `childId` and `reason`: why an unfinished child is acceptable.

| Action | Fields it accepts |
| --- | --- |
| `start` | `title`, `role`, `issue`, `stage`, `tasks` |
| `update` | `title`, `role`, `stage`, `tasks`, `note` |
| `end` | `outcome`, `summary`, `changedPaths`, `acknowledgements` |

## Result

The first line is `session.<action>: <title>`. The title is the argument `title` when you sent one. Otherwise it is the result's `title`, `session.title`, or `sessionId`.

`session.test.ts` asserts `session.start: Gateway work` for a start titled `Gateway work`. The operation receives:

```json
{
  "title": "Gateway work",
  "role": "orchestrator",
  "issue": "PROJ-1",
  "stage": "planning",
  "plan": ["one", "two"]
}
```

An end with no `title` uses the result. The test asserts `session.end: ses_1` when `structuredContent.sessionId` is `ses_1`. The body after the blank line equals the `session.end` operation result.

A successful `end` clears the role stored for this process.

## Errors

A field on the wrong action does not call `session.start`, `session.update`, or `session.end`. The text contains `Not used by this action; remove:` (`session.test.ts`). The full sentence from the handler is `Not used by this action; remove: (<field names>)`.

`session` does not rewrite an authorization failure into the "You may not" sentence. `security.test.ts` only requires a revoked credential to fail the call and to avoid data reads. The authorization message is `The delegation credential is no longer valid.` when the token is rejected.

## Example

Update from `session.test.ts`:

```json
{
  "action": "update",
  "stage": "verifying",
  "note": "halfway",
  "tasks": [{ "title": "one", "status": "in_progress" }]
}
```

End from `flow.test.ts` (the operation result's title in that test is `Flow`):

```json
{
  "action": "end",
  "outcome": "completed",
  "summary": "Done",
  "changedPaths": ["a.ts"]
}
```

`session.test.ts` uses that same end input and asserts the body matches a direct `session.end` call.

## See also

- [Get context](projects-context.md)
- [Make the first five calls](../quickstart.md)
- [Handle errors](../errors.md)
