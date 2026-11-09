---
id: D20
status: accepted
date: 2026-11-09
decided-by: orchestrator
---

# D20: A corrective Execution is bound to its Correction; Reports are classified by that binding; Community keeps evidence references, Cloud keeps code

## Status

Accepted (orchestrator, 2026-11-09) on the user's addendum to Phase 17. It refines D19; it does not replace it.

## Context

D19 selected Correction context for a worker by finding open Corrections on its Brief. With several open Corrections on one Brief that leaks the wrong ones. The user also wants a later Cloud feature (rich Fix Briefs with code, typed Fix Reports, per-model reliability views) to start from reliable shared data without Community storing source code.

## Decision

- **Explicit assignment.** A corrective Execution is bound to its Correction through the existing `Execution.taskId` and `RunTaskAttempt` (task, execution, attempt number), with `FindingRemediation.executionId` per targeted finding. `brief_context` returns Correction context only for the Correction the joined Execution is assigned to. An ordinary implementation Execution gets none. A Correction may exist before any Execution is assigned.
- **Report classification by structure.** An ExecutionReport is *corrective* when its Execution's `taskId` is a `correction` task, *review* when the Execution role is `reviewer`, otherwise *implementation*. Headings and `bodyMarkdown` are never used to classify. No new Community report kind is added. Cloud presents its own `reportType: fix` on top of this.
- **Evidence by reference.** Findings carry file path, line range, revision, diff identity, observed behaviour, expected behaviour, violated requirement and required correction inside the existing `descriptionMarkdown` and `evidence` fields. Unknown revisions stay null. Community stores no source snapshots.
- **Correction authoring standard.** A Correction description states: original requirement, actual implementation, defect, source evidence (code excerpts allowed where the orchestrator already read them), expected behaviour, required correction and what must stay unchanged, and verification. The text is in `guidance/reviews.md`.
- **Provenance from Phase 09.** Source Execution, base and head revision and changed paths come from `RepositoryChange` (Phase 09). The accepted phase commit is not assumed to equal the worker's state.
- **Handoff.** Phase 17i documents and tests how Cloud composes the `CloudFixHandoff` view from existing resources, and which parts are guaranteed or optional.

## Rationale

Existing relations already express the assignment, so no assignment table is needed. Structured classification keeps Cloud filters reliable. Evidence by reference keeps Community small and private code in the hosted product.

## Alternatives considered

- Keep selecting Corrections by Brief: rejected (wrong Corrections reach the wrong worker).
- A Community `fix` report kind: rejected (hosted presentation concern).
- Store code snapshots in Community: rejected (belongs to Cloud private storage).

## Consequences

17b, 17c, 17d, 17e, 17f and 17g change as listed in their briefs; 17i is added after 17h.
