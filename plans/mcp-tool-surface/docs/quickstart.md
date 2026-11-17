# Make the first five calls

Call context, describe, read, write, and session update, in that order.

## Before you begin

You need a connected 876 MCP server. Your identity comes from the launcher, from your parent, or from the Brief id you pass to `projects_context`. Do not call `projects_session` `start` when a session is already running.

The requests below are the arguments in `mcp/src/gateway/*.test.ts`. Responses quote only the lines those tests assert, plus the first-line rule in the gateway.

## 1. Get context

Pass the Brief id from your prompt. Omit `handoff` unless you need it. Handoff is off unless `include` lists it.

```json
{
  "brief": "brf_1"
}
```

`flow.test.ts` and `context.test.ts` assert this first line, and the test asserts these headings:

```text
context: assignment, project, run, guidance

## Assignment
## Project
## Run
## Guidance
```

The call joins the Brief once. Later sections read the project and run ids out of that assignment.

## 2. Look up the write

Call describe before the first write of a kind. This call is `describe.test.ts` for `issue.get`. The same shape is what you ask for `issue.update` before step 4. The test asserts `Use: projects_write` for that action.

```json
{
  "resource": "issue",
  "action": "update"
}
```

The `issue.get` response starts:

```text
describe: issue.get

issue.get (read) — 
Use: projects_read
Input (JSON Schema):
```

The schema JSON follows. It has no `$schema` key. The page ends with:

```text
Example:
none
```

`projects_describe` returns `Example:` `none` for every operation. The handler sets that literal.

## 3. Read a record

```json
{
  "resource": "issue",
  "refs": ["PROJ-1"]
}
```

`action` defaults to `get`. `flow.test.ts` stubs the issue fixture titled `Fix workspace detail 404s` and asserts that the text contains that title. For one ref the first line is `issue.get: PROJ-1`.

A missing issue and an issue you may not see return the same text (`read.test.ts`):

```text
issue.get: PROJ-9

PROJ-9: not found.
```

## 4. Change a record

```json
{
  "resource": "issue",
  "action": "update",
  "items": [
    {
      "ref": "PROJ-1",
      "input": { "status": "in_review" }
    }
  ]
}
```

`flow.test.ts` asserts that the first line matches `issue.update: <token> updated` and that the issue update runs once. `write.test.ts` uses `priority: "high"` and asserts the same first-line pattern.

To see the result without writing, set `dryRun` to `true`. The first line from `write.test.ts` is:

```text
issue.update: 1 of 1 succeeded (dry run)
```

The body contains `Dry run: nothing was written.` and the normalized input, including `"priority":"high"`.

## 5. Update the session

Send your plan when the work changes. Keep one task `in_progress`. `session.test.ts` asserts that this call reaches `session.update` with these fields:

```json
{
  "action": "update",
  "stage": "verifying",
  "note": "halfway",
  "tasks": [
    { "title": "one", "status": "in_progress" }
  ]
}
```

The note is work state only.

## What you do next

The end-to-end test then checks docs, files a report, and ends the session.

Check the paths you changed:

```json
{
  "name": "docs.check",
  "input": {
    "project": "prj_1",
    "paths": ["file.ts"]
  }
}
```

`flow.test.ts` asserts the first line `docs.check: done`.

File the execution report:

```json
{
  "name": "execution.report",
  "input": {
    "execution": "agex_1",
    "bodyMarkdown": "## Completed",
    "status": "final",
    "result": "completed"
  }
}
```

`flow.test.ts` asserts the first line `execution.report: done`.

End the session with `outcome`, `summary`, and `changedPaths`. See [Track session](reference/projects-session.md).

## See also

- [Get context](reference/projects-context.md)
- [Look up operations](reference/projects-describe.md)
- [Read records](reference/projects-read.md)
- [Change records](reference/projects-write.md)
- [Track session](reference/projects-session.md)
- [Handle errors](errors.md)
