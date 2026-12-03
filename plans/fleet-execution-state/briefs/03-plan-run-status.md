# Plan Run status while Briefs are ready

Issue: PROJ-266
Repository: /root/wt/fleet-execution-state (branch fix/fleet-execution-state). Edit only there. Do not commit.
Another worker edits agent-session and daemon code at the same time; stay in the plans, runs and briefs
modules and their tests.

Read `AGENTS.md`, then PROJ-266 in 876 Projects.

## Problem

On 2026-12-02 the INV-251 plan Run `plans/application-module-standard` became `completed` while several of
its Briefs were still `ready`. After that the Briefs could not be launched and the Run could not be reopened,
so the orchestrator had to write a new plan folder to carry the open work.

## Requirements

1. Find what completes a Run (final reports, Run-step completion, plan import) and make it complete only when
   every Brief and phase of the Run is terminal (completed, cancelled or skipped).
2. Launching a `ready` Brief of a completed Run reopens the Run to running, or is refused with a message that
   names how to reopen it; pick one and state why in the report.
3. Re-importing a plan with new or changed Briefs reopens a completed Run.
4. Tests for each rule; run scoped tests and typecheck and report results.
