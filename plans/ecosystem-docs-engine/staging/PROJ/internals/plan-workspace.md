---
title: Plan Workspace architecture
summary: Separation of Plans, immutable PlanRevisions, PlanDocuments, and PlanAssociations from Progressive Docs and Delivery.
layer: internals
kind: architecture
sources:
  - apps/api/src/modules/plans/plans.service.ts
  - apps/api/src/modules/plans/plan-documents.repository.ts
  - apps/api/src/modules/plans/plan-associations.repository.ts
  - apps/api/src/modules/plans/plans.routes.ts
  - apps/api/src/modules/plans/plans.content.ts
  - apps/api/prisma/schema/plans.prisma
replaces:
  - /root/projects/876-projects/docs/architecture/projects-plan-workspace.md
---

# Plan Workspace architecture

Plans describe **intended work**. Docs describe **the software as it exists**. Delivery records **what happened**. Plan Workspace enforces strict content and persistence separation across these three domains: Plans never publish through Progressive Docs and never appear in Docs navigation or Docs search.

## Data model and ownership

The Plans module (`apps/api/src/modules/plans/`) owns four core records:

- **`Plan`:** Project-scoped canonical planning record living at `/projects/:projectId/plans/:planId`, with its own search index over revision text independent of Docs search.
- **`PlanRevision`:** Immutable snapshot storing one complete Markdown or RichDoc body, authorship, status, summary, source reference, and a monotonically increasing revision number unique within its Plan. Revisions have no Docs sections, publication states, or merge lifecycle.
- **`PlanDocument`:** Supplementary files from a planning folder (`runbook`, `guidance`, `research`, `verification`, `reference`) stored alongside the Plan and cited by Decisions through `supports` references (`apps/api/src/modules/plans/plan-documents.repository.ts`).
- **`PlanAssociation`:** Validated links tying a Plan to tenant- and project-owned work records (`apps/api/src/modules/plans/plan-associations.repository.ts`).

## Pinning and canonical invariants

- **Strict revision integrity:** Runs pin a `planId` and a `PlanRevision`; RunTasks pin a `planId`; Run adoption records preserve immutable history. Database constraints verify that every pinned revision belongs to its pinned Plan.
- **No cross-domain persistence links:** Software Entities may describe a Plan's intended scope without turning the Plan into software documentation. Plan tables and Docs tables never carry foreign keys to each other.
- **Single canonical field (`planId`):** Run and RunTask APIs, SDK contracts, MCP tools, and database tables use `planId` exclusively — there are no legacy Wiki aliases, fallback reads, dual storage paths, or compatibility redirects from retired Wiki URLs.
- **Pure rendering and diffing:** Plan export (`plan-export.render.ts`, `plan-export.assets.ts`) and content/completeness checks (`plans.content.ts`) operate purely on Plan revisions and artifacts.

{% used-by targets=["concept:PROJ/projects-domain-model", "feature:PROJ/preferences-and-planning-records"] %}
- Project Plans routes (`/v1/organizations/:organizationId/projects/:projectId/plans` and `/v1/organizations/:organizationId/plans`).
- `plan.import` workflow and `eight76 plans import` / `export`.
{% /used-by %}

{% source path="apps/api/src/modules/plans/plans.service.ts" role="owner" /%}
{% source path="apps/api/src/modules/plans/plan-documents.repository.ts" role="owner" /%}
{% source path="apps/api/src/modules/plans/plan-associations.repository.ts" role="owner" /%}
{% source path="apps/api/src/modules/plans/plans.routes.ts" role="owner" /%}
{% source path="apps/api/src/modules/plans/plans.content.ts" role="enforcer" /%}
{% source path="apps/api/prisma/schema/plans.prisma" role="owner" /%}
