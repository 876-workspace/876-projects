---
id: D06
status: proposed
date: 2026-11-09
---

# D06: Decisions are database entities, and one file each in the repository

## Context

A `Decision` table exists (run/plan/phase/step, status, rationale, supersede chain) with MCP tools and a project page. The user sees decisions as a key to software documentation and understanding. Revision 1 proposed project-wide numbers (`D-12`). The Codex draft pointed out that plan-scoped numbers keep imported file ids (`D08`), and it added revisions and pinned references.

## Decision

- **In 876**, extend the existing entity: `projectId`; number scoped to its Plan (project-scoped when no Plan); ADR fields (context, alternatives, consequences, verification); `DecisionRevision`; status flow `proposed → accepted | rejected`, `accepted → superseded`; `decidedAt/By`, `provenance` (`native | imported`), `sourceRef`.
- A changed **choice** supersedes. A changed **description** is a revision.
- `DecisionReference` links decisions to plans, phases, briefs, executions, reports, issues, goals, doc pages and sections, software entities, code paths, PRs and other decisions. Each link has a relation, an optional pinned revision and provenance, with reverse lookup.
- References store canonical ids. Display is `D08` inside its Plan and `<PLAN-KEY>/D08` elsewhere. Markdown syntax is `[[decision:D08]]`; RichDoc uses a typed reference node.
- Imported "accepted" is a source assertion, not human approval.
- **In the repository**, each decision is one file `decisions/Dnn-slug.md` with front matter `{ id, status, date, supersedes? }`. `plan.md` holds only an index.

## Why

One file per decision maps 1:1 to the entity and can be cited from briefs without copying. Entities with revisions and references power hover cards, backlinks, impact on supersession and docs staleness (D14).
