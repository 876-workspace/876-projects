---
id: D15
status: accepted
date: 2026-11-13
---

# D15: Detailed plans and briefs are the default, and missing sections are reported

## Context

The owner (2026-11-13): "Plans and briefs must be detailed."

`plans.detailLevel` and `briefs.detailLevel` already default to `detailed`, and the guidance entry `preferences/brief-detail` states what that means. `DOCUMENT_TEMPLATES` in `sdk/src/guidance/contracts.ts` lists the sections of a plan, a runbook, the shared rules, a brief and a small brief, each marked `required`, `conditional`, `recommended` or `optional`. Only reports are checked against their template (`evaluateReport`). A plan or brief with half its required sections is accepted silently.

## Decision

- Generalise `evaluateReport` into `evaluateDocument(templateKey, body)` in the same file: it returns the required sections that are missing, matching headings and synonyms as it does for reports. `evaluateReport` calls it.
- Plans are checked against the template `plan`, briefs against `brief` or `brief-small` (by `Brief.size`), on `plan_create`, `plan_update`, `briefs_create`, `briefs_update` and `plan_import`.
- New preference `planning.completenessCheck`: `off` (default), `warn`, `block`; organization, team and project scope; enforced (`guidance/planning-records.md` §5).
  - `warn`: the record is saved and the missing sections are returned in the tool result.
  - `block`: the record is not saved; error `projects/planning-incomplete` (422) lists the sections.
- `plan_import` under `block` imports nothing when any plan or brief in the folder is incomplete, and lists every incomplete file.
- Conditional sections are never reported as missing: the server cannot tell whether their condition holds.
- Detail levels are unchanged. A brief index (a phase file that only lists child briefs) is checked against the two sections an index must have, `goal` and `scope`, not the full template.

## To confirm before the child brief

How an index brief is recognised today (`ParsedBrief` has `parentKey`; a brief with children is an index). Use that; do not add a front-matter flag.

## Why

A default that nothing checks is a wish. The templates already define "detailed"; reporting what is missing costs one function call and tells the agent exactly what to add.

## Rejected

- `block` as the default: it would stop solo agents that write a short plan for a small change.
- Checking length or word count: length is not detail.

## Amendments

- 2026-11-13: the default of `planning.completenessCheck` is `off`. 876 records whatever shape of plan and brief a team writes and does not warn about a shape it did not ask for. An organization that wants its plans and briefs checked sets `warn` or `block`; 876's own organization sets `warn`.
