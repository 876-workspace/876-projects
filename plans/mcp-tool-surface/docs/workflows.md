# Workflows

A workflow is one named operation you run with `projects_workflow`.

There are 27. The names match plan §6.2 and the `route=workflow` rows of `inventory.csv`. Each line is the first sentence of the description registered for that tool. Call `projects_describe` with `resource: "workflow"` and `action` set to the name for the input schema. The example in that response is `none`.

| Workflow | What it does |
| --- | --- |
| `capture.develop_into_plan` | Develop an inbox Capture into a draft Plan, preserving its original source and body. |
| `capture.promote` | Promote a capture into an issue in the selected project. |
| `code.reconcile` | Reconcile a GitHub pull request with current remote state, updating reviews and checks. |
| `delegate.cancel` | Stop a worker that 876 launched. Requires `confirm: true`. |
| `delegate.start` | Hand work to another agent. A success first line is `delegate.start: started`. |
| `delegate.wait` | Block until a child finishes, or until timeoutMs passes. |
| `development.reconcile` | Reconcile one Run: link touched software, record changed paths, verify reread references, resolve Docs obligations from the server-known diff, and return server-verified Docs health. |
| `docs.annotate_error` | Update one error explanation with explicit origin evidence and an optimistic version. |
| `docs.check` | Call with every path you changed before `projects_session` end. |
| `docs.collect_reference` | Collect a bounded authoritative OpenAPI document or static 876 error registry locally, redact sensitive examples, and refresh the Project reference only when its fingerprint changes. |
| `docs.draft` | Bounded markdown draft for documenting a Plan phase, computed on demand from stored records: objective, linked Issues, accepted Decisions, completed Execution report summaries, known changed paths and suggested pages to update. |
| `docs.init` | Run once per repository when the `docs.check` workflow reports no profile or an empty Software map. |
| `docs.write` | Write up to eight documentation pages (units) per call, anchored to their source paths. |
| `execution.report` | Attach a written report to a session Execution and its Run, never a new Issue. |
| `execution.report_promote` | Promote a final research or design Execution Report to an internal Docs page draft, carrying sources and a link to the report. Requires `confirm: true`. |
| `execution.review` | Record your review of a worker's Execution: one verdict and every finding in a single call. |
| `github_issue.publish` | Deliberately publish reviewed formal work after preview. |
| `issue.mark_duplicate` | Mark one existing issue as a duplicate of a canonical issue. |
| `plan.coordinator_claim` | Explicitly record this Execution as the coordinator of a Plan, ending the previous coordinator row. |
| `plan.import` | Import a planning folder into 876. |
| `plan.supersede` | Replace current plans with an existing successor atomically. Requires `confirm: true`. |
| `plan_artifact.publish` | Publish an uploaded HTML file as a new immutable artifact version with its static fallback and searchable summary. |
| `release.prepare` | Create a draft Release for one unit from its unreleased change entries. |
| `review.machine_scan` | Check one Execution against recorded facts and add findings for what fails: failed verifications, and changed files outside the Brief's scope or inside its forbidden paths. |
| `run.complete` | Finalize an implementation attempt once with a truthful result, completionSummary and the admitted root finalizingExecutionId. Requires `confirm: true`. |
| `run.workflow_apply` | Optionally stage a workflow on a Run: research-only, research-then-implement, or implement-review. |
| `software.structural_seed` | Seed the structural software map: create the application anchor plus one proposed stub per app/package/service root with root source bindings. |

`delegate.start: started` is the first line `handleWorkflow` writes. No test asserts that string.

`issue.mark_duplicate` is destructive in the catalog and does not require `confirm`.

## Check docs for the paths you changed

`flow.test.ts` and `workflow.test.ts`. The input is the operation input. `docs.check` has no `dryRun` field, so `dryRun: true` validates only and does not call the handler.

```json
{
  "name": "docs.check",
  "input": {
    "project": "prj_1",
    "paths": ["file.ts"]
  }
}
```

Success first line: `docs.check: done`. The body equals a direct `docs.check` call (`workflow.test.ts`).

Dry run first line: `docs.check: previewed`. The body contains `Dry run: nothing was written.` and `"paths":["file.ts"]`.

## File an execution report

`flow.test.ts` uses this input and asserts `execution.report: done`:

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

`workflow.test.ts` uses a longer `bodyMarkdown` (`## Completed` and a list item `API contracts`) and asserts that the body equals a direct `execution.report` call. The created report id in that double is `agexrpt_1`.

## Preview docs init

`workflow.test.ts`. `docs.init` has a `dryRun` field, so the handler runs with that flag set.

```json
{
  "name": "docs.init",
  "input": {},
  "dryRun": true
}
```

The handler is called with `dryRun: true`. The text contains `docs.init: previewed` and `Dry run: nothing was written.`

## See also

- [Run a workflow](reference/projects-workflow.md)
- [Look up operations](reference/projects-describe.md)
- [Handle errors](errors.md)
