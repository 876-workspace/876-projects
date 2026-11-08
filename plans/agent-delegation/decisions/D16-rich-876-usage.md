# D16 — Agents are encouraged to use 876 Projects richly

Status: accepted (user, 2026-11-08: "I'd still want the AIs to use up 876 projects as much as possible, create goals whenever they see fit, it's encouraged, it keeps work organized, don't undersell 876 projects").

## Decision

- Guidance encourages orchestrators to create or reuse Goals, Issues (with acceptance criteria and dependencies), Plans, Decisions, Runs and Briefs whenever they help organize work, and to record verification and documentation. Nothing in guidance calls these optional ceremony.
- What is removed is ceremony on the **launch path** only: no record is a prerequisite for launching a worker, and missing records never block work.
- Every managed delegation creates a Brief (D08); every attached child is an Execution with lineage (D03).
- The default MCP profile exposes the organizing tools (`goal_create`, `goal_update`, `issue_create`, `issue_update`, `plan_create`, `plan_update`, `decisions_create`, `runs_create`, `run_steps_create`, `briefs_create`, `briefs_update`, `delegate*`, reports, verification); admin/rare tools stay in `full`.

## Why

876's value is organized, durable work history. The failures came from launch machinery, not from records.
