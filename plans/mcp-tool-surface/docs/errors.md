# Handle errors

Every gateway error sets `isError` to true. The text still starts with the operation line, a blank line, and then the message.

`structuredContent` for an error the gateway itself writes is `{ "error": { "code", "message" } }`. The message is the sentence below. Codes are the ones in `gatewayError` and `toolError` calls.

Do this when you see each sentence.

## Unknown names

`Unknown resource "<resource>". Resources you may use: <comma list>.`

Code `validation/unknown-resource`. Call `projects_describe` with no arguments and use a resource from that list. A feature that is off is hidden, so it looks unknown here. `read.test.ts` asserts the `nothing` sentence. `describe.test.ts` asserts it too, and on describe the list also includes `workflow`.

`"<resource>" has no action "<action>". Actions: <comma list>.`

Code `validation/unknown-action`. Use an action from the list. `read.test.ts` asserts `"workspace" has no action "list". Actions: get.` `describe.test.ts` asserts `"issue" has no action "explode". Actions: get` plus the rest of the list.

`<resource>.<action> is a <read|write|workflow|context|session> operation; call <tool> instead.`

Code `validation/wrong-tool`. Call the named tool. `read.test.ts` asserts this for `docs.check` (`projects_workflow`), `issue.create` (`projects_write`), and `context.assignment` (`projects_context`). Passing `resource: "workflow"` and `action: "docs.check"` to read produces `docs.check is a workflow operation; call projects_workflow instead.`

`Unknown workflow "<name>". Workflows: <comma list>.`

Code `validation/unknown-workflow`. The first line is `<name>: failed`. `workflow.test.ts` asserts this for `nothing.here`, and asserts that `issue.get` is also unknown as a workflow.

`Unknown operation "<id>". projects_describe lists the operations you may use.`

Code `validation/unknown-operation`. This is the id-level message inside the registry. The gateway tools answer with the unknown-resource or unknown-action sentence first. `registry.test.ts` asserts the unknown-operation sentence for `nothing.here`.

## Invalid input

First failure for that operation on this connection:

```text
Invalid input for <resource>.<action>: <one Zod issue per line, as path: message>
Input schema:
<compact schema>
```

A later failure of the same operation:

```text
Invalid input for <resource>.<action>: <Zod issues>. projects_describe returns the schema.
```

Code `validation/invalid-arguments`. `registry.test.ts` asserts both shapes for `issue.get` with `{ "nope": 1 }`, including `Input schema:` the first time, no `$schema` key, and `projects_describe` the second time. Fix the fields and retry. The schema in the first error is enough. You can also call `projects_describe`.

`This operation does not check revisions; send the item without expectedRevision.`

The item fails. Remove `expectedRevision`. `write.test.ts` asserts this for `issue_comment.create`. `issue.update` does accept `expectedRevision`.

`Not used by this action; remove: (<fields>)`

Code `validation/invalid-arguments` on `projects_session`. Remove the named fields. `session.test.ts` asserts the prefix `Not used by this action; remove:` and asserts that no session operation runs. The field list in parentheses is what `session.ts` appends.

`This operation takes no refs; put identifiers in filter or input.`

Code `validation/refs-not-supported` on read, or `validation/item` on a write item. Put the id in `filter` or in `input`. No test asserts this sentence.

`Send at most 25 items per call.`

Code `validation/batch-too-large`. Split the call. `write.test.ts` and `read.test.ts` assert this for 26 items or 26 refs.

A gateway argument the lenient adapter rejects, including an unknown property, fails the call and does not run a handler (`security.test.ts`). TODO(verify): the exact sentence for an unknown property.

## Authority

`You may not <action> <resource>[ for <ref>]: <reason>. To ask for access, create an access_request.`

The reason is the authorization layer's message. When that message already ends with a period, the composed line has two periods, because the template adds another period before `To ask for access`.

`write.test.ts` asserts `You may not update issue for CONSOLE-12` and the access_request sentence on one item of a batch. The other items still run.

A revoked delegation token uses the reason `The delegation credential is no longer valid.` (`tool-authorization.ts`). An expired token uses `The delegation credential has expired.` `security.test.ts` asserts the revoked sentence, and the access_request sentence, for `projects_context` and `projects_describe`. For context the action is `get` and the resource is `context`. For describe the action is `describe`.

Read, write, and workflow rewrite an unauthorized result into this sentence. Session does not. It returns the operation's own error under the session first line.

Create an `access_request` with `projects_write` (`resource: "access_request"`, `action: "create"`) and keep doing work that does not need the refused record.

A missing record and a record you may not read use the same text, so a read does not show that the record exists:

```text
issue.get: PROJ-9

PROJ-9: not found.
```

`read.test.ts` asserts that a `projects/not-found` error and an `auth/forbidden` error produce that same text.

## Features and operator commands

`<resource>.<action> is turned off for this organization (<feature>).`

Code `projects/feature-disabled`. `registry.test.ts` asserts `goal.get is turned off for this organization (goals).` `security.test.ts` asserts the same shape for `goal.list` (`goals`) and `cycle.list` (`cycles`). Do not retry until the organization turns the feature on. Describe will not list it while it is off.

`<resource words> is an operator action and is not available to agents. A person can run: <command>.`

Code `validation/operator-only`. The resource words are the resource id with underscores replaced by spaces. The command is the catalog `cli` value, which already starts with `eight76`. `registry.test.ts` asserts `is an operator action` and `A person can run: <cli>.` A person runs that command. The eighteen commands are in [Move from a legacy tool to an operation](migration.md).

## Confirm, dry run, and retries

`<resource>.<action> cannot be undone. Repeat the call with confirm: true if that is intended.`

Code `validation/confirm-required`. Nothing is written. Repeat the same call with `confirm: true` only when you mean it. Write actions in this set are `delete`, `unlink`, `supersede`, `mark_duplicate`, `cancel`, and `complete`. Workflows in this set are `delegate.cancel`, `plan.supersede`, `run.complete`, and `execution.report_promote`. `issue.mark_duplicate` is a workflow and is not in the workflow set, so it does not ask for `confirm`.

`Dry run: nothing was written.`

This is a success header, not an error, unless every item failed validation. The first line for a write ends with ` (dry run)`. A workflow first line says `previewed`.

`Already applied with this idempotencyKey; returning the earlier result.`

The earlier result is returned and the handler does not run again. Use the same key only to retry the same items. A different payload is a different call. The memory lasts one hour in this MCP process. A restart can write again.

`<ok> of <total> succeeded.`

Batch header in the body. Then one line per item: `<index> <ref or new>: ok <id>` or `<index> <ref or new>: failed: <message>`. Read the failed lines, fix those items, and send them again. Leave out the items that succeeded, or repeat the whole call with the same `idempotencyKey` only when you want the earlier result back.

## Context section failures

`Unavailable: <message>`

A context section failed and the other sections are still returned. `context.test.ts` asserts `## Run` then `Unavailable: Run service is down`. Read that section again, or call `projects_read` for the record.

`The project for this work is unknown. Pass project, or an issue that belongs to one.`

The docs section returns this, after `Unavailable: `, when you pass `paths` and the assignment has no project. No test asserts the sentence. Pass a Brief whose issue has a project, or set `PROJECTS_PROJECT_ID`.

## See also

- [Get context](reference/projects-context.md)
- [Change records](reference/projects-write.md)
- [Run a workflow](reference/projects-workflow.md)
- [Sources](sources.md)
