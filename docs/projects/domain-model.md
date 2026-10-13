# Projects domain model

The shared manifest at `packages/projects/src/vocabulary.ts` owns product labels
and definitions. This implementation is a full vocabulary migration, superseding
the compatibility and feature-flag sections of the v2 proposal. Modern names
apply to storage, contracts, MCP tools, routes, and presentation. There are no
legacy aliases, redirects, terminology toggles, or “formerly” hints.

## Planning and scheduling

- **Project:** a durable workspace for an independently managed body of work.
- **Goal:** substantial work broken down into related Issues, using the `goal`
  work-item type. Test: will we track several Issues together?
- **Milestone:** an observable result the Project pursues. Test: could we tell
  when it has been achieved? Milestones group Issues by purpose.
- **Issue:** one coherent change, task, feature, or bug. Structure is optional.
- **Plan:** a revisioned Wiki document describing intended work. Issue-owned
  Plans expose an `IssuePlan` projection; general Plans use the `Plan` resource.
  Both use the Plan vocabulary. Harness plan mode is separate.
- **Cycle:** an optional scheduling window. Its descriptive field is `focus`.

A Goal is something we work on. A Milestone is something we can observe after
enough work is done. Issues independently reference a parent Issue, a Milestone,
and a Cycle; no Goal–Milestone containment constraint exists. Only a parent of
type `goal` is a Goal. Other hierarchy links remain sub-Issue relationships.
Milestone start and target dates remain available; scheduling belongs to Cycles.

## Execution and evidence

- **Run:** one implementation attempt for an Issue.
- **Step:** a bounded stage of a Run, qualified as Run Step where ambiguous.
  Steps belong to Runs, not Plans. Optional grouping kinds are `group` and `gate`.
- **Agent:** the worker identity recorded on an Execution, not a separate entity.
- **Execution:** one Agent's participation in one Run; delegation uses a
  parent/child Execution tree.
- **Brief:** bounded instructions for an Execution, with an `objective` field.
  An Execution references zero or one Brief.
- **Report:** an Execution's durable partial or final account. Global surfaces
  say Execution Report to distinguish it from analytics in the Reports area.
- **Verification:** structured evidence attached to a Run, optionally scoped
  to a Step, Brief, or Execution.
- **Session:** an advanced runtime connection, distinct from Run and Execution.

Run and Report completion fields use `result`; Steps use `objectiveMarkdown`.
Never use Milestone for execution results. Qualify external CI and workflow runs.
Historical titles, comments, report bodies, and other authored text are preserved.

## Relationships

```text
Project
 ├── Goals, Milestones, Cycles, Issues
 └── Issue
      ├── optional Goal parent
      ├── optional Milestone
      ├── optional Cycle
      ├── optional current Plan, with immutable revisions
      └── Runs
           ├── Steps
           ├── Executions, with parent/child delegation
           │     Brief → Execution → Reports
           └── Verification
```

Grouping by Goal and then Milestone is a presentation view. A Milestone can span
several Goals and Cycles. Bugs and single changes need no Goal; never create an
Milestone per Issue or a Cycle without scheduling intent.

## Knowledge and navigation

Software Entities retain Feature, Subsystem, Component, Service, API, Data Model,
Workflow, Decision, and Documentation. Qualify cross-layer Features as Software
Feature. Task Lists retain their own grouping and scheduling behavior.

Software vocabulary is separate from Projects work vocabulary. A Software
Feature is durable application capability, while a Feature Issue is schedulable
work. Product Areas, Subsystems, and Software Features describe the application;
Goals, Milestones, Issues, and Runs describe managed work and delivery. Compact
Run context uses `milestone` for the Issue result and `steps` for stages inside
that Run.

Delivery and Reports retain their area names. Existing Milestone navigation now
uses Milestones and `/milestones`; the removed Phase routes have no redirects.

## Breaking contract and deployment

The migration at
`apps/projects-api/prisma/migrations/20261013000000_vocabulary_full_rename/migration.sql`
renames tables and columns and converts structured vocabulary values. Deploy the
API, shared packages, UI, and MCP together; old clients must update. No dual
read/write paths or old resource endpoints remain.

Canonical resources include `milestones`, `runs`, `runSteps`, `executions`,
`briefs`, and `verifications`. MCP uses `milestones_list`, `milestone_get`,
`runs_create`, `run_steps_create`, `execution_create`, and
`verification_create`. The Issue Plan operations use `issue_plan_*`, distinct
from the general `plan_*` operations.
