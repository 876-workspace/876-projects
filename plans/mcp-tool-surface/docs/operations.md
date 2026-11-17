# How operations work

An operation is `resource.action`, such as `issue.update`. A workflow name, such as `docs.check`, is an operation id too.

You pass `resource` and `action` to `projects_read` or `projects_write`. You pass the whole name to `projects_workflow`. The server validates `input` with that operation's schema, checks the feature and the principal, then runs the wrapped handler.

## Find the input schema

Call `projects_describe` with `resource` and `action` before the first write of a kind.

```json
{ "resource": "issue", "action": "update" }
```

The result's `Use` line is `projects_read`, `projects_write`, or `projects_workflow`. The input schema is compact JSON Schema with the `$schema` key removed. `Example:` is `none`.

If you skip describe and the input is invalid, the first error for that operation on this connection includes the same schema. The next error tells you to call `projects_describe`. See [Handle errors](errors.md).

`projects_read` copies `filter` onto the operation input. It writes `limit` when the schema has `limit`, and it writes `cursor` onto `cursor`, `startingAfter`, or `starting_after`. A ref is written into the operation's ref field (`refParam` in the catalog). Create does not take `ref`. `expectedRevision` is copied only when the schema has that field.

## Resources

`projects_describe` with no arguments prints one line per resource you may use. The summary is the sentence in this table, which is the table in the gateway code. The code constant matches plan §6.1, including the five sentences that contain an apostrophe.

| Resource | Summary |
| --- | --- |
| `acceptance_criteria` | Acceptance criteria on an Issue |
| `access_request` | A worker's request for access to an Issue or capability |
| `activity` | Recent activity in a project |
| `authorization` | The user's recorded authorization for a piece of work |
| `brief` | A worker assignment on a Run step |
| `capture` | A captured idea or note waiting to be organized |
| `change_entry` | An entry in a change tour |
| `change_tour` | A guided tour of a change set |
| `code_attribution` | Which run or agent wrote which code |
| `code_branch` | The Git branch for an Issue |
| `code_pull_request` | A pull request linked to work |
| `correction` | A correction to a recorded fact |
| `custom_module` | A custom record module |
| `custom_record` | A record in a custom module |
| `cycle` | A scheduled iteration of work |
| `decision` | A recorded choice with its reasons |
| `decision_impact` | What a Decision affects |
| `decision_reference` | Links between a Decision and other records |
| `delegation` | A delegated worker's state |
| `deployment` | A recorded deployment |
| `development_reconciliation_candidate` | Code activity not yet linked to work |
| `discussion` | A discussion thread |
| `discussion_post` | A post in a discussion |
| `docs_gap` | Missing or stale documentation |
| `escaped_defect` | A defect found after release |
| `execution` | An agent session on a Run |
| `execution_item` | An item an execution worked on |
| `execution_report` | An execution's report of what it did and checked |
| `execution_rollup` | A summary across an execution and its children |
| `execution_timeline` | The timeline of an execution |
| `execution_turn` | One turn of an execution |
| `finding` | A review finding |
| `github_issue` | A GitHub issue linked to an 876 Issue |
| `github_repository` | A connected GitHub repository |
| `goal` | A result that groups Issues |
| `guidance` | A guidance document served by 876 |
| `initiative` | A group of projects toward one outcome |
| `initiative_update` | A status update on an initiative |
| `issue` | A unit of work with acceptance criteria |
| `issue_comment` | A comment on an Issue |
| `issue_dependency` | A blocking relation between Issues |
| `issue_development_link` | A branch, commit or PR linked to an Issue |
| `issue_plan` | An Issue's implementation plan |
| `issue_relation` | A non-blocking relation between Issues |
| `label` | A label for Issues |
| `phase_note` | A note on a plan phase |
| `plan` | A plan for a Goal or delivery |
| `plan_artifact` | A file or exhibit attached to a plan |
| `plan_document` | A document in a plan |
| `plan_exhibit` | An exhibit shown in a plan |
| `plan_feedback` | Feedback on a plan |
| `plan_phase` | A phase of a plan |
| `planning_capability` | What planning features are available |
| `preference` | A resolved preference setting |
| `project` | A project |
| `project_resource` | A link or resource on a project |
| `project_update` | A project status update |
| `record_attachment` | A file attached to a record |
| `release` | A release of a unit |
| `release_notes` | Notes for a release |
| `release_unit` | A releasable unit |
| `report` | A delivery, time, health or workload report |
| `repository` | A repository registered in 876 |
| `review_finding` | Findings from reviews |
| `review_pattern` | Recurring review patterns |
| `review_quality` | Review quality measures |
| `review_unreviewed` | Changes nobody has reviewed |
| `run` | A delivery run with steps and workers |
| `run_step` | A phase of a Run |
| `run_task` | A tracked task on a Run |
| `session` | An agent session |
| `software_entity` | A documented part of the software |
| `task_list` | A task list |
| `template` | A template for records |
| `time_entry` | Time recorded against work |
| `time_summary` | Totals of recorded time |
| `verification` | A recorded check and its result |
| `work_item_type` | A kind of work item |
| `workflow_state` | A workflow state for Issues |
| `workspace` | The current workspace |

There is no summary for the word `workflow`. Describing `resource: "workflow"` therefore prints `workflow — TODO(guidance): resource summary`.

Read actions on a resource are `get`, `list`, `search`, and `history`, plus any other read the catalog has, such as `issue.get_brief`. Write actions are the rest, except workflows and operator commands.

## Batching

`projects_read` accepts up to 25 refs. They run up to five at a time, in order. One ref returns that record under `resource.action: <ref>`. Several refs return `resource.action: <succeeded> record(s)` and a `records` array.

`projects_write` accepts 1 to 25 items of one resource and one action. They run in order, one at a time. Each item is authorized on its own. One refusal does not stop the others.

Lists default to 10 records and accept at most 50 (`limit`).

## Dry run

Set `dryRun` to `true` on `projects_write` or `projects_workflow`.

When the operation schema has `dryRun` or `preview`, the server sets that field and calls the handler. `issue_plan.update` and `docs.init` do this. `write.test.ts` asserts `dryRun: true` on the issue-plan call. `workflow.test.ts` asserts it on `docs.init`.

When the schema has neither field, the server validates and does not call the handler. The body starts `Dry run: nothing was written.` A write's first line ends with ` (dry run)`. A workflow's first line says `previewed`.

## Confirm

These write actions refuse to run until `confirm` is `true`: `delete`, `unlink`, `supersede`, `mark_duplicate`, `cancel`, `complete`.

These workflows do too: `delegate.cancel`, `plan.supersede`, `run.complete`, `execution.report_promote`.

The sentence is `<resource>.<action> cannot be undone. Repeat the call with confirm: true if that is intended.` Send `confirm: true` only when you intend the effect.

## Idempotency

Pass `idempotencyKey` on a write or a workflow. The server stores the result for that key, that operation, and a hash of the items, for one hour, in this MCP process, up to 500 entries. A repeat returns the earlier result and adds `Already applied with this idempotencyKey; returning the earlier result.` A different payload is stored separately. A dry run is not stored. A second process, or a restart, does not see the key.

## Projection

`view` defaults to `summary`.

Summary keeps identity and status fields: `id`, `key`, `identifier`, `number`, `title`, `name`, `status`, `state`, `priority`, `updatedAt`, `url`, `count`, `total`, `totalCount`, `hasMore`, `has_more`, and `nextCursor`. It walks two levels into nested objects. Each record is one line: `{key or identifier or id} — {title or name} ({status or state})`.

`detail` returns the operation result unchanged.

`fields` is a list of dot paths. `read.test.ts` asserts that `fields: ["issue.title"]` on an issue get returns `issue: {"title":"Fix workspace detail 404s"}` and the same object in `structuredContent`. Arrays in summary and fields views keep the first `limit` entries.

Text with no structured object is cut at 1,500 characters and ends with `… (view: "detail" for more)`. Lines the wrappers appended, such as a guidance notice, stay after the projected text.

On a summary list, when the raw payload says more remain and the last item has a string `id`, `structuredContent.nextCursor` is that id. Pass it back as `cursor`. TODO(verify): no test asserts the cursor value.

## See also

- [Look up operations](reference/projects-describe.md)
- [Read records](reference/projects-read.md)
- [Change records](reference/projects-write.md)
- [Workflows](workflows.md)
- [Move from a legacy tool to an operation](migration.md)
