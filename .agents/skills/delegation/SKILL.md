---
name: delegation
description: Coordinate authorized AI delegation or invoke another model CLI for a scoped task.
---

# delegation

Current user and harness instructions decide whether delegation is allowed and which model to use.
This skill grants no delegation, commit, push, or external messaging permission.

Track work in 876 Projects and follow the MCP server's delegation guidance.
Start workers with the `delegate.start` workflow or `eight76 delegate`.

Issue status is live: an Issue moves to In progress (`in-progress`) when a worker or orchestrator starts it, In review (`in-review`) when its PR opens or only owner-led verification remains, and Done (`done`) when its PR merges; back to To do or Canceled when work is abandoned. 876 makes these moves automatically (delegation start, a final completed report, a merged linked PR, finalize and reconcile); they only go forward, never touch Canceled Issues, and are recorded in Issue history with the actor. If you start or abandon work outside those paths, move the Issue yourself.

Write each worker a Brief that names its scope, the files it may touch and the checks it must
run. Workers never commit or push; the orchestrator reviews the full diff before committing.

## Write Briefs the worker can act on alone

- A Brief is self-contained: quote the few rules, Decisions and facts the worker needs, and name
  exact files and functions. Never tell a worker to read another Brief, a whole report, the plan or
  every Decision.
- Never ask a worker to open generated contracts (for example `apps/billing-api/contracts/v1/openapi.json`);
  name the package script that regenerates them.
- A sub-agent or worker prompt is only the Brief pointer.
- Verification and documentation Briefs run at low effort; implementation Briefs at medium.
