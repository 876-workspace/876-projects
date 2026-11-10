# Execution reviews: Cloud handoff

## Purpose

Cloud builds its Fix Brief, Fix Report and reliability work from shared Projects data alone. The Community side stores references and identities; it stores no source code. The SDK helper `getCorrectionHandoff(client, organizationId, correctionTaskId)` (exported from `@876/projects/reviews`) composes one `CorrectionHandoff` view from existing resources. It writes nothing and launches nothing.

## Shape

`CorrectionHandoff`: `originalBriefId`, `correctionTaskId`, `sourceExecutionIds`, `correctiveExecutionIds` (empty until a worker is bound), `findingIds`, `sourceReportIds`, `correctiveReportIds`, `sourceRevision`, `baseRevision`, `evidenceReferences`, `expectedBehavior`, `correctionRequirements`, `evidenceStatus` (`available`, `partial` or `unavailable`).

## Where each field comes from

| Field                                                                       | SDK call                                                                                   |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `correctionTaskId`, `expectedBehavior`, `correctionRequirements`            | `delivery.tasks.retrieve` (task description and content)                                   |
| `findingIds`, `evidenceReferences`, `originalBriefId`, `sourceExecutionIds` | `reviews.findings.list`, keeping findings whose remediations name the Correction           |
| `correctiveExecutionIds`                                                    | `delivery.tasks.attempts` (RunTaskAttempt executions) and finding remediations             |
| `sourceReportIds`, `correctiveReportIds`                                    | `delivery.executions.reports.list`, classified with `reviews.reports.work`                 |
| `sourceRevision`, `baseRevision`                                            | `delivery.attribution.get({ executionId })` (`change.headRevision`, `change.baseRevision`) |

## Guaranteed and optional

Guaranteed: ids, model identity (through `reviews.reports.work`), finding text and status history (finding remediations). Optional: revisions, line ranges, change records and a related report. Missing data is `null` or an empty list; nothing is guessed from Git, from the final accepted commit or from report headings.

## Identifying a corrective Report

A Report is corrective when its Execution is bound to a `correction` task (`Execution.taskId`, `RunTaskAttempt`). `reviews.reports.work` returns `work: 'corrective'` from that structure, never from the text.

## Permissions

A reader needs read access to the project and its Executions. All reads go through the Projects API and its tenant checks.

## Missing Git evidence

`evidenceStatus` is `available` when every source Execution has a change record with a head revision and every finding has at least one evidence item, `partial` when some do, and `unavailable` otherwise. Without a change record, `sourceRevision` is `null`. The accepted commit is not substituted.

## What stays in Cloud

Code snapshots, Fix Brief rendering, `reportType: fix`, source storage, retention and secret scanning, and analytics.
