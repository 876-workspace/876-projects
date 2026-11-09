---
id: D16
status: accepted
date: 2026-11-09
decided-by: orchestrator
---

# D16: Run structure and attribution

## Status

Accepted (orchestrator, 2026-11-09), answering the user's question about how work, agents, models and files are attributed.

## Context

The user: 876 Projects is "the AI attribution layer, the software understanding layer and the project management layer"; looking back at a session we must see what the orchestrator did, which phase was done by which agent and model, and which files each model edited. Earlier everything appeared as "Run 1" or "Run 2". `Run.number` counts per Issue. Executions already record harness, model, effort and lineage. `RepositoryChange` records changed paths per Run but not per Execution.

## Decision

- One delivery is a **Plan** (the design) executed by a **Run** (the work on a branch), titled after its outcome. Phases are **PlanPhases** (persistent) with **RunSteps** (per-Run progress). Assignments are **Briefs** and child Briefs. Every agent session is an **Execution** with lineage and catalog model identity. Each fix is a new attempt on the same Brief. Reports are **ExecutionReports**, and choices are **Decisions**.
- Phase 09 adds `RepositoryChange.executionId`. The daemon posts each Execution's diff against its baseline. A commit is recorded as a `RepositoryChange` with `headRevision` and links to the Executions whose paths it contains. Git commits carry no AI attribution lines; the attribution lives in 876.
- Run titles are required and descriptive. Surfaces show the title, and the number only to tell Runs of one Issue apart.
- Until Phases 07 and 09 exist, attribution is captured in report front matter and in the runbook status table, and imported later (plan §18.3).

## Rationale

This reuses existing entities. The one missing link is file changes per Execution; with it, "which model edited this file" becomes a query instead of a guess.

## Alternatives considered

- Commit trailers naming the model: rejected (user rule: no AI attribution in git), and trailers cannot express several workers per commit.
- A new "Session" entity: rejected; Execution already is the session.

## Consequences

The daemon must post diffs for observed and managed executions. Manual launches outside the daemon are attributed through reports and import.
