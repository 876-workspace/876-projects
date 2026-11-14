---
id: D19
status: accepted
date: 2026-11-13
---

# D19: Plans, Briefs and Reports have a place for documentation, and 876 fills what it can

## Context

`DOCUMENT_TEMPLATES` (`sdk/src/guidance/contracts.ts`): the `plan`, `brief`, `brief-small` and `report-implementation` templates have no documentation section. `brief_context` already returns predicted documentation requirements for a Brief's paths (`briefDocsRequirements` and `formatBriefDocs` in `apps/api/src/modules/docs/docs.brief.ts`, headed "Docs you must publish"). The worker instructions ask a report to list "the docs you published or your no-impact reasons", which no template section holds.

The owner does not want a workflow forced on anyone (D17), and does want documentation to "stick" and to be "programmatic".

## Decision

Three sections, none of them a gate (`guidance/agent-text.md` §11):

| Template | Key | Heading | Use | Who fills it |
| -------- | --- | ------- | --- | ------------ |
| `plan` | `documentation` | Documentation | `recommended` | the planner |
| `brief`, `brief-small` | `docs` | Docs you must publish | `recommended` | 876 pre-fills it in `brief_context` from the Brief's paths; the author may add to it |
| `report-implementation` | `docs` | Documentation | `recommended` | 876 appends it on submit |

- **876 writes the report's list.** On `execution_report_submit`, the server appends the section from what that Execution actually did: each page it published with `docs_write` (unit key and state) and each no-impact reason it recorded. The worker writes "How it works now" (definitions plan D14) and any question for a person; it does not retype the list.
- `recommended` sections are never reported as missing by the completeness check. A team whose plans have no documentation section is not warned.
- For an organization whose Documentation module is off, the three sections have the use `disabled`.

## To confirm before the brief

How a section's `use` is overridden per organization today, so `disabled` uses the same mechanism; and that every `docs_write` and no-impact record carries the Execution id (`DocsRequirementResolution.executionId` exists; page revisions to be checked).

## Why

A list the server can compute should be computed. That makes the record accurate in every workflow and costs the agent nothing.

## Rejected

- Required sections: they would warn teams whose workflow has no such section, against D17.

## Amendments

- 2026-11-13: sections changed from `required` to `recommended`, and the report list made server-filled, after the owner's feedback.
