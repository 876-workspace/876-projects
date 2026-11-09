# Reviews, findings and corrections: agent-facing text (Phase 17, D19)

Written by the orchestrator (D17). Workers copy these strings exactly. Replace nothing, shorten nothing.

## MCP tool: `execution_review_submit`

Description:

```text
Record your review of a worker's Execution: one verdict and every finding in a single call. Set execution to the reviewed session id. Use it after you read the report, the diff and the checks. Retrying the same sourceRef returns the existing review. Recording a review never launches a worker. Requires projects:write.
```

Parameter descriptions:

| Parameter | Text |
| --------- | ---- |
| `execution` | `The Execution you are reviewing, not your own.` |
| `verdict` | `accepted: the work meets the Brief. changes_requested: corrections are needed. blocked: it cannot be accepted until something outside the work is resolved. inconclusive: the evidence is not enough to decide.` |
| `summary` | `What you checked and what you concluded, in a few sentences.` |
| `reviewedRevision` | `Git revision or diff reference you reviewed, when known.` |
| `criteria` | `Acceptance criteria you checked, as written in the Brief.` |
| `verificationIds` | `Verification records that support this review.` |
| `sourceRef` | `Your own stable id for this review, so a retry does not create a second one.` |
| `findings` | `One entry per distinct problem. Leave it empty when you found none.` |
| `findings[].title` | `Short name for the problem.` |
| `findings[].description` | `What is wrong and what the Brief required instead.` |
| `findings[].category` | `incorrect-implementation, missing-requirement, missing-test, regression, security, contract-violation, scope-violation, missing-docs, wrong-assumption, environment, maintainability.` |
| `findings[].severity` | `critical, major, minor or suggestion. critical and major must be resolved or dismissed before an accepted verdict.` |
| `findings[].cause` | `implementation, brief_ambiguity, environment, preexisting, review_error or unknown. Say unknown when you cannot tell; do not blame the model by default.` |
| `findings[].attribution` | `confirmed, probable or unknown.` |
| `findings[].evidence` | `File and lines, a revision, a failed verification, an acceptance criterion or a Decision. Only what you observed.` |

## MCP tool: `review_findings_list`

Description:

```text
List review findings with execution, brief, run, status, severity, category and model filters. Returns titles, severities, causes and statuses without descriptions.
```

## MCP tool: `finding_update`

Description:

```text
Update one finding: mark it addressed with the Execution or Verification that corrected it, verified once you confirmed the fix, or dismissed with a reason. Verified needs a Verification record or your own note on what you ran. Requires projects:write.
```

## Errors

| Code | Message |
| ---- | ------- |
| `projects/review-self-review` | `A review must come from someone other than the Execution it assesses.` |
| `projects/review-open-blocking-findings` | `An accepted verdict cannot carry open critical or major findings. Resolve or dismiss them, or use changes_requested.` |
| `projects/finding-not-found` | `That finding does not exist or you cannot read it.` |
| `projects/finding-invalid-transition` | `That finding cannot move from {from} to {to}.` |
| `projects/finding-verification-required` | `Marking a finding verified needs a Verification record or a note on what you ran.` |

## Brief context block for a Correction

Added to `brief_context` only when the Brief has an open Correction. Heading and sentences exact:

```markdown
## Correction

This is a correction of earlier work on this Brief. Fix only the findings below; the Brief's scope and rules are unchanged.

{findings, one per block: "F01 (major, missing-test): title", then the description and the evidence}

Required: {correction.description}
When done, report each finding as addressed with the check you ran.
```

## Review section of a report (repository fallback)

Section names the importer reads, under `## Orchestrator review (attempt N)`: `### Findings` and `### Corrections`. A finding line: `F01 — <title> · <severity> · <category> · cause: <cause>`, then `Evidence:` and `Required fix:` lines. A correction line: `C01 — addresses F01[, F02] · <worker> · status planned|done|verified`.

## Guidance suggestion (Phase 17h)

Text shown when a pattern repeats; the numbers fill in:

```text
This kind of finding ({category}) was confirmed {count} times on {model family} in {briefs} Briefs. Consider adding a rule to its model guidance. Supporting findings: {ids}.
```
