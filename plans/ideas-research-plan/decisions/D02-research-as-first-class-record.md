# OPEN: Model Research as a first-class record rather than an Issue type

Status: Proposed (draft for orchestrator and owner review)

## Context

Issue PROJ-427 asks for Research records with Question, Scope, Sources, Findings, Limitations, and Recommendation, linked to Ideas, Decisions, Plans, Goals, and Issues, and asks to settle whether a `research` Issue type is enough.

Today, Issues in `apps/api/src/modules/issues/issues.schemas.ts` support `typeKey` and `workKind` (including `investigation`), but every Issue counts toward open Issue totals, Goal progress, Cycle throughput, and worker execution queues. Pre-promotion research gathered around an Idea should not inflate Issue counts or appear as committed delivery work.

## Decision

Introduce a dedicated `Research` record (`projects_research`) in the Ideas and Research module, separate from `Issue`. Research records hold structured fields matching `.agents/rules/projects/templates.md` (`question`, `scope`, `sources`, `findings`, `limitations`, `recommendation`), have their own lifecycle (`open`, `in-progress`, `complete`, `archived`), and link many-to-many to Ideas, Decisions, Plans, Goals, and Issues.

## Rationale

- Keeps exploratory research out of Issue counts, Goal completion rollups, and delivery queues until promoted.
- Gives research a first-class schema for structured sources, findings with verification status, and proposed follow-up Issues.
- Makes standalone research (such as competitor audits of Linear, Notion, Zoho Projects, and Zoho Bigin) searchable and reusable across multiple Ideas, Plans, and Decisions.

## Alternatives considered

- **Use an Issue with `typeKey: "research"`:** Reuses existing Issue lists and views, but violates the core goal of keeping exploratory thinking separate from tracked delivery Issues and lacks structured fields for sources, findings, and one-click Issue extraction.
- **Store Research only as `PlanDocument` files inside a Plan:** Works only after a Plan exists; cannot attach to an unpromoted Idea or be queried across Projects.

## Consequences

- Adds dedicated tables (`projects_research`, `projects_research_links`, `projects_research_reports`) and API/SDK/MCP/CLI surfaces.
- The existing `Research` Issue type can remain for committed investigation work inside a delivery Run, while exploratory research lives in Research records.
- Promotion from Research findings can create one or more real Issues in one step, preserving the link back to the Research record.
