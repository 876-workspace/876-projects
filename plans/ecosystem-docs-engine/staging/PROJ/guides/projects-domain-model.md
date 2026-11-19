---
title: How the Projects domain model works
summary: Core work, delivery, documentation, preference, decision, and review concepts in 876 Projects.
layer: guides
kind: concept
sources:
  - apps/api/prisma/schema/project.prisma
  - apps/api/src/modules/projects/project-lead.ts
  - apps/api/src/modules/projects/project-progress.service.ts
  - sdk/src/types/software.ts
replaces:
  - /root/projects/876-projects/docs/projects/domain-model.md
---

# How the Projects domain model works

876 Projects separates work into three linked models: **work planning** (Projects, Goals, Cycles, Issues, Plans), **delivery execution** (Runs, Briefs, Executions, RunTasks, Reports, Reviews, Verification), and **software documentation** (Software Entities and Progressive Docs).

## Definition

### Work planning

- **Project:** Owns Issues, Goals, Cycles, Plans, and Software Entities. Each Project has at most one lead, explicit health (`no-signal`, `on-track`, `at-risk`, or `off-track`), and optimistic concurrency via revision numbers.
- **Goal:** Groups Issues toward an observable result with an optional target date. Goal is its own entity and acts as the workflow milestone — never a work-item type.
- **Cycle:** Schedules Issues into a time-boxed period without changing their Goal or Task List.
- **Issue:** The durable work record. Sub-issue hierarchy follows work-item type levels: Subtask (`0`), Task and Bug (`1`), and Feature (`2`).
- **Plan:** Records intended work alongside stored planning documents (runbook, guidance, research, verification, and reference files).

### Delivery execution

- **Run:** One implementation attempt at an Issue.
- **Brief:** A bounded assignment with a size (`small`, `medium`, or `large`), an optional parent Brief for chunked work, and a captured context snapshot taken before work starts.
- **Execution:** An agent session participating in a Run, carrying optional native harness reference metadata. Multiple Executions can attempt the same Brief sequentially as continuations with derived attempt numbers (`1..N`).
- **RunTask:** Tracks semantic plan progress inside a Run.
- **Report and Verification:** Reports record execution outcomes (including system-written `recovery` reports when a worker exits without reporting), while verification records establish evidence.
- **Execution Review and Finding:** A Review records a verdict (`accepted`, `changes_requested`, `blocked`, or `inconclusive`) on one Execution. Findings belong to a Review, carry sequential labels (`F01`, `F02`), and move through `open`, `addressed`, `verified`, or `dismissed`. A `correction` RunTask addresses open findings.

### Software documentation and governance

- **Software Entity:** Describes existing software across fifteen entity kinds in five families. Work items (Projects, Goals, Issues, Plans) are never Software Entities; instead, work links to the software entities it changes.
- **Decision:** A plan-scoped numbered record with an immutable revision per edit and typed links to background documents and Software Entities. Superseding a Decision marks linked documentation stale.
- **Preferences:** Scoped configuration values (organization, team, project, or user) protected by optimistic revision checks.

## Invariants

- **Lineage is independent of Run membership:** A child Execution keeps its parent link even when placed on a sub-Issue's Run in the same tenant.
- **Process lifecycle governs session liveness:** Agent session state (`active`, `idle`, `stalled`, or `ended`) trusts runtime binding status and heartbeats when bound, falling back to server activity timestamps only when unbound. Telemetry never proves semantic completion.
- **Project health is never inferred:** Health defaults to `no-signal` and changes only by explicit write. Progress across work, runs, verification, and documentation is always derived on read, never stored.
- **Single-writer Project lead:** Changing a Project's lead updates the canonical membership lead and legacy user mirrors atomically; the lead cannot be removed as a collaborator or member.
- **Active Team protection:** A Team cannot be removed from a Project while it still owns non-terminal Issues in that Project.
- **Escaped defects stay separate from verdicts:** A review recorded for an escaped defect never counts as an acceptance verdict on the original Execution.

## Relationships

| Domain | Connects to | How |
| --- | --- | --- |
| Project | Teams and Collaborators | Teams express group ownership; collaborators track membership roles (`lead`, `editor`, and others) |
| Run | Executions, Briefs, RunTasks, Reports | A Run groups the Briefs, Executions, progress tasks, and evidence for one Issue attempt |
| Execution | Usage observations and Reviews | Deduplicated usage observations roll up into Execution usage; Reviews record verdicts and Findings |
| Software Entity | Decisions and cross-project entities | Decisions govern entities and invalidate docs on supersession; relations may point across Projects in the same organization |

{% under-the-hood title="Under the hood" targetEntity="module:apps/api/projects" %}
See the Internals domain entities specification for Prisma models, `applyProjectLead` (`apps/api/src/modules/projects/project-lead.ts`), `getProjectProgress` (`apps/api/src/modules/projects/project-progress.service.ts`), and exact conflict codes.

{% source path="apps/api/src/modules/projects/project-lead.ts" symbol="applyProjectLead" role="enforcer" /%}
{% source path="apps/api/src/modules/projects/project-progress.service.ts" symbol="getProjectProgress" role="owner" /%}
{% source path="sdk/src/types/software.ts" symbol="SOFTWARE_ENTITY_KINDS" role="owner" /%}
{% /under-the-hood %}
