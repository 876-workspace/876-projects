---
id: D13
status: accepted
date: 2026-11-13
---

# D13: A Docs page shows why the software is the way it is, from the planning records

Builds on D14 of `plans/preferences-and-planning-records` (Decisions feed Progressive Docs), which is implemented: Decision references to `software-entity` and `doc`, staleness on supersede, and `docs_check` reporting changed Decisions.

## Context

The owner (2026-11-13): "I see that guidance and research is sometimes unnecessary context but how can this also benefit docs. I want to be able to understand the code being generated."

A Docs page says what the code does. The planning records say why, what was considered, and what changed. Today a reader has to find the Plan, then the Decisions, then the Reports, by hand. Research is not stored at all (D12).

## Decision

Each kind of planning record has one fixed route into Docs. Nothing is copied; pages link.

| Record | Route into Docs |
| ------ | --------------- |
| Decision | Already linked to entities and pages with `governs`. A Business Rule page with status `specified` must name its Decision (D02). |
| Research document | A Decision cites it. `decisionTargetTypeSchema` gains `plan-document`; the relation is `supports`. The page shows it as "Background" through the Decision. |
| Report | Its section "How it works now" (D14) is returned by `phase_docs_draft` and is the starting text for feature, workflow and subsystem pages. The page lists the Runs that changed its sources under "Changed by". |
| Guidance document | Each term it defines becomes a `concept` page; each error text it fixes is the `message` of an `error` page. Written by the orchestrator at the end of the delivery. |
| Verification document | A manual check that will be repeated becomes a `how-to` page. One-off checks stay Verification records. |
| Reference document | Linked from the page it illustrates. |
| Runbook, `tools/` | No route. They describe one delivery. |

- The Docs reader gains one panel on entity pages, "Why it is this way": governing Decisions with status, their background documents, and the Runs that changed the entity's sources, newest first (labels in `guidance/docs.md` §6).
- The panel reads existing data: `DecisionReference`, `SoftwareEntityLink`, `RepositoryChange` with `executionId`. The only new data is the `plan-document` reference target.
- No automatic writing of pages from records. Agents write pages; records are linked.

## To confirm before the child brief

Which existing query returns "Runs that changed this entity's sources" (`apps/api/src/modules/projects/project-traces.service.ts` and `software.service.ts` line ~568 both join links and bindings). Reuse it; do not add a second.

## Why

Understanding generated code needs three things in one place: what it does (the page), why (Decisions and their background), and what changed last (Reports). All three already exist or are added by D12 and D14; this decision only connects them.

## Rejected

- Generating pages from plans automatically: plans describe intent, and intent is not always what was built.
- Delivering research and guidance to future agents as context: it is the "unnecessary context" the owner names. Agents get the entity, its page and its governing Decisions through `software_context`; background is one explicit read away.
