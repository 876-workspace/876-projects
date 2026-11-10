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
| `findings[].description` | `What you observed, what the Brief required instead, and the change needed. Name the file and lines when you know them.` |
| `findings[].category` | `incorrect-implementation, missing-requirement, missing-test, regression, security, contract-violation, scope-violation, missing-docs, wrong-assumption, environment, maintainability.` |
| `findings[].severity` | `critical, major, minor or suggestion. critical and major must be resolved or dismissed before an accepted verdict.` |
| `findings[].cause` | `implementation, brief_ambiguity, environment, preexisting, review_error or unknown. Say unknown when you cannot tell; do not blame the model by default.` |
| `findings[].attribution` | `confirmed, probable or unknown.` |
| `findings[].evidence` | `File and lines, a revision or diff, a failed verification, an acceptance criterion or a Decision. Only what you observed; leave a revision out when you do not know it.` |
| `findings[].requirement` | `The acceptance criterion or Brief sentence the work failed to meet.` |

## MCP tool: `review_findings_list`

Description:

```text
List review findings with execution, brief, run, status, severity, category and model filters. Returns titles, severities, causes and statuses without descriptions.
```

Parameter descriptions:

| Parameter | Text |
| --------- | ---- |
| `execution` | `Only findings of this reviewed Execution.` |
| `brief` | `Only findings on this Brief.` |
| `run` | `Only findings on Executions of this Run.` |
| `status` | `open, addressed, verified or dismissed.` |
| `severity` | `critical, major, minor or suggestion.` |
| `category` | `One of the finding categories.` |
| `model` | `Only findings on Executions of this model key.` |

## MCP tool: `finding_update`

Description:

```text
Update one finding: mark it addressed with the Execution or Verification that corrected it, verified once you confirmed the fix, or dismissed with a reason. Verified needs a Verification record or your own note on what you ran. Requires projects:write.
```

Parameter descriptions:

| Parameter | Text |
| --------- | ---- |
| `finding` | `The finding to change.` |
| `status` | `addressed: a corrective attempt fixed it. verified: you confirmed the fix. open: the fix did not work. dismissed: it is not a defect to fix.` |
| `note` | `What you checked or why you dismissed it. Required to verify without a Verification, and to dismiss.` |
| `executionId` | `The Execution that corrected the finding. Required to mark it addressed unless you give a Correction.` |
| `verificationId` | `The Verification record that proves the fix.` |
| `correctionTaskId` | `The Correction that addressed the finding.` |
| `dismissReason` | `review_error, out_of_scope, accepted_risk or duplicate. Required to dismiss.` |

## MCP tool: `correction_create`

Description:

```text
Create a Correction for one or more open findings of an Execution: the work a corrective attempt must do. Describe it using the sections in the Correction standard. Creating a Correction never launches a worker. To have a worker take it, put the Correction id in that worker's prompt next to the Brief id. Requires projects:write.
```

Parameter descriptions:

| Parameter | Text |
| --------- | ---- |
| `findings` | `The findings this Correction addresses, by id.` |
| `title` | `Short name for the corrective work.` |
| `description` | `Follow the Correction standard: original requirement, actual implementation, defect, source evidence, expected behavior, required correction, verification.` |

## `brief_context` parameter `correction`

```text
The Correction you were asked to carry out, when your prompt names one next to the Brief. Without it you receive no correction context.
```

## Correction standard

Used in the `description` of `correction_create` and rendered in the Correction block. Headings exact:

```markdown
### Original requirement
What the Brief asked for, quoted or cited by section.

### Actual implementation
What the work did, with file paths and revision.

### Defect
Exactly why it does not meet the requirement.

### Source evidence
Files, line ranges, revisions, failed checks, and code excerpts you already read.

### Expected behavior
What correct behavior looks like, including the edge cases that matter.

### Required correction
What must change and what must stay unchanged.

### Verification
The checks that must pass before a finding can be marked verified.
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

Added to `brief_context` only when the joined Execution is assigned to a Correction (the `correction` parameter). Heading and sentences exact:

```markdown
## Correction

This is a correction of earlier work on this Brief. Fix only the findings below; the Brief's scope and rules are unchanged.

{findings, one per block: "F01 (major, missing-test): title", then the description, the requirement and the evidence}

{correction.description}
When done, report each finding as addressed with the check you ran.
```

## Review section of a report (repository fallback)

Section names the importer reads, under `## Orchestrator review (attempt N)`: `### Findings` and `### Corrections`. A finding line: `F01 — <title> · <severity> · <category> · cause: <cause>`, then `Evidence:` and `Required fix:` lines. A correction line: `C01 — addresses F01[, F02] · <worker> · status planned|done|verified`. Optional lines under a finding or correction: `Source execution:`, `Correction task:`, `Corrective attempt:`, `Revision:`, `Expected:`, `Related report:`, `Verification:`.

## Guidance suggestion (Phase 17h)

Text shown when a pattern repeats; the numbers fill in:

```text
This kind of finding ({category}) was confirmed {count} times on {model family} in {briefs} Briefs. Consider adding a rule to its model guidance. Supporting findings: {ids}.
```

## MCP tool: `review_machine_scan`

Description:

```text
Check one Execution against recorded facts and add findings for what fails: failed verifications, and changed files outside the Brief's scope or inside its forbidden paths. No model is called. A failing check is a possible defect, not a confirmed one; confirm or dismiss it in your own review. Requires projects:write.
```

## MCP tool: `escaped_defect_record`

Description:

```text
Record a defect found after the work was accepted: link the bug Issue to the Execution that introduced it. It adds one finding marked escaped to that Execution. Say unknown when you cannot tell which Execution introduced it. Requires projects:write.
```

Parameter descriptions:

| Parameter | Text |
| --------- | ---- |
| `issue` | `The bug Issue that revealed the defect.` |
| `execution` | `The Execution that introduced it, when you know it.` |
| `title` | `Short name for the defect.` |
| `description` | `What went wrong and what the Brief required instead.` |

## MCP tool: `review_quality`

Description:

```text
Per model, effort and harness: reviewed work, first-pass acceptance, findings, rework, repair success and measured usage, with sample sizes. Unreviewed work is shown as unknown. Costs are estimates from the usage ledger, not bills.
```

Parameter descriptions:

| Parameter | Text |
| --------- | ---- |
| `since` | `Only work created at or after this time (ISO 8601).` |
| `until` | `Only work created before this time (ISO 8601).` |
| `project` | `Only work in this Project.` |
| `briefSize` | `Only Briefs of this size: small, medium or large.` |
| `briefKind` | `Only Briefs of this kind.` |
| `harness` | `Only this harness.` |
| `model` | `Only this model key.` |
| `effort` | `Only this reasoning effort.` |
| `guidance` | `Split results by the revision of this guidance slug that each Execution received.` |
| `role` | `originating: the model that did the work. correcting: the model that repaired it.` |

## MCP tool: `review_unreviewed`

Description:

```text
Finished Executions with a report and no review, so nothing is accepted by default.
```

Parameter descriptions:

| Parameter | Text |
| --------- | ---- |
| `project` | `Only Executions in this Project.` |
| `since` | `Only Executions finished at or after this time (ISO 8601).` |
| `role` | `Only Executions with this role.` |

## MCP tool: `review_patterns`

Description:

```text
Recurring confirmed finding categories by model family, with supporting finding ids and counts.
```

Parameter descriptions:

| Parameter | Text |
| --------- | ---- |
| `since` | `Only findings created at or after this time (ISO 8601).` |
| `minCount` | `Smallest number of findings that makes a pattern. Default 3.` |
| `minBriefs` | `Smallest number of distinct Briefs. Default 2.` |
