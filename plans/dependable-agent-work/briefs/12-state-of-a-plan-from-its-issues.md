# State of a plan from its Issues

Issues: PROJ-1616. Report: `reports/12-state-of-a-plan-from-its-issues.md`.

## Objective

A Plan, its phases and its Run follow the work, whoever does it: an orchestrator with workers, one agent alone, a cloud agent or a person. A delivered phase accepts its Decisions.

Read `../decisions/D06-decisions-of-delivered-phases.md` and `../decisions/D07-issues-drive-the-state-of-a-plan.md` first. Phases 10 and 11 must be in your branch.

## Scope

- `apps/api/src/modules/delivery/delivery.status-cascade.ts`, `delivery.run-auto-close.ts`, `delivery.plan-approval.ts` (one function), `delivery.plan-import.ts` (the call at the end)
- `apps/api/src/modules/issues/issues.service.ts` and `issue-links.service.ts`, only the calls after a change of state
- `apps/api/src/modules/development-links/development-links.github.ts`, `apps/api/src/modules/external-work-items/github-issue-sync.ts`, `apps/api/src/modules/issue-claims`, `apps/api/src/modules/agent-sessions/agent-session.service.ts`: the same call, nothing else

## Faults to repair

| Issue | Fault | Where | What is wrong | Wanted |
| --- | --- | --- | --- | --- |
| PROJ-1616 | Plan in draft while its phases are delivered | `cascadeImplementationStart` | It is called only for a Run that is set to implementing, a worker on a Brief, a handoff that starts, and the reconcile. | Also when an Issue of a phase starts. |
| PROJ-1616 | Phase that stays planned during the work | `delivery.status-cascade.ts` | The cascades write `done` for a phase and never `active`. | `active` from the first started Issue or worker. |

Confirm each one in the code first. Example on live: the Plan "Widgets and feature flags" is draft and its Run proposed, while most of its phase Issues are done.

## Current code

- `cascadePhasesOfIssuesSafely` and `cascadePhaseIssuesClosed` already complete a phase when its Issues are closed. They are reached only through `closeRunsForIssuesSafely`, after an Issue closed.
- Issues change state through several paths: a single and a bulk update, `transitionForDelivery`, `moveForClaim` and `advanceForDelivery` in `issues.service.ts`, a merged pull request in `development-links.github.ts`, the sync with GitHub, duplicates in `issue-links.service.ts`, and restored claims. Some run inside the transaction of their caller.
- A Plan finds its Run by `Run.planId` or by `PlanAssociation` with the type `run` or `issue`.
- `planRunImplementationHops` gives the allowed steps to implementing. A blocked, verifying or ended Run has none.

## Target design

### 1. One entry

`cascadeIssueProgressSafely(tenantId, organizationId, issueIds)` in the delivery module. It reads the present state of the Issues and does all of the following. It never throws, and it logs the ids on a failure. It runs after the transaction commits, never inside it. A caller that runs inside another transaction hands the ids to the one that commits.

1. Find the phases that are linked to the Issues by `PlanPhaseIssue`. Without one, stop after this single query.
2. For a phase that is `planned` with an Issue in a started or completed state: set it to `active`.
3. Start its Plan (draft to active) and its Run with the existing function. Without a Run, start the Plan alone and create nothing.
4. When all Issues of the phase are closed and one is done: `cascadePhaseIssuesClosed`, then accept its Decisions (point 3).
5. Then the closing of Runs as today.

`closeRunsForIssuesSafely` uses this entry in place of `cascadePhasesOfIssuesSafely`, so each path calls one function once.

### 2. Which Run

The open Run that is pinned to the Plan or linked to it. With several, the one that is already implementing. With none of those, the newest. The others stay as they are. The Issue of that Run moves to its started state with `advanceForDelivery` when it has not started. This must not call the entry again for ever: an Issue that is no phase Issue ends at step 1.

A Run that started this way has no execution. Look at what treats a Run without executions as stalled, lost or finished (`delivery.execution-sweep.ts`, `trackingHealth`, `decideRunClosure`), and make sure that none of them closes or warns while phases are still open.

### 3. Decisions of a delivered phase

`acceptDecisionsOfDeliveredPhase(phaseId)` beside the service of Phase 10, in one transaction:

- Agreed, proposed Decisions that reference the phase or have its `phaseId`, and those of the Plan that name no phase.
- They become accepted with `acceptedVia: delivered`, `acceptedPhaseId` and the revision, by the system and without a person. One event each, and the open notices about them are marked as seen.
- Nothing happens in a project with the setting `human`, or when the setting cannot be read.
- An open question stays. Its orchestrators get one notice: the phase was delivered with this question open.
- A phase that has running workers is not delivered yet, as `cascadePhaseIssuesClosed` already says.

### 4. Import

After an import that linked Issues to phases, call the entry with those Issues. So a plan that is imported late shows its true state at once. The import also names the phases without an Issue.

### 5. A worker on a Brief

When the first worker on a Brief of a phase starts, set the phase to `active` too.

## Tests to write

| Case | Expected |
| --- | --- |
| A phase Issue moves to in progress by hand, by a claim, by a bulk change, by a session and by a pull request | Phase and Plan active, Run implementing, each once |
| An Issue goes straight from to do to done | The same, and the phase is done |
| A canceled Issue, alone and beside a done one | Nothing starts; the phase is done |
| An Issue moves back to to do | Nothing moves back |
| A Plan that is completed or superseded, a Run that is blocked | Unchanged |
| Two open Runs of one Plan | Only the chosen one starts |
| Two Issues of one phase closed at the same time | One set of events, each Decision accepted once |
| Delivered phase with an agreed, an open and a rejected Decision | One accepted, one notice, one unchanged |
| The setting `human` | The phase is done, no Decision is accepted |
| An Issue without a phase | One extra query |
| The cascade fails | The Issue keeps its new state, one line in the log |
| A plan with three phases, one delivered, no execution | The Run stays open without a warning |

## Constraints

- No timer and no new job. The change of an Issue drives it.
- Phase 2 changes the end of a session, Phase 3 the reports in the import. Add only the call in those files.
- A bulk change of 200 Issues makes one call, not 200.

## Out of scope

- The look of the live view and of the plan map. The owner redesigns them. This phase makes the stored states true.
- When a Goal completes (PROJ-1390).

## Acceptance criteria

- [ ] The report lists every place that writes the state of an Issue, and how each reaches the entry.
- [ ] A plan that is carried out by an agent that never talks to 876 reaches active, and then completed, through its Issues alone.
- [ ] A change of an Issue without a phase is not measurably slower.

## Verification

`pnpm test:api:delivery-db`, `pnpm test:api:issues-db`, `pnpm test:api:plans-db` and `pnpm test:api:github-db` with PostgreSQL, the changed test files, and the typecheck of `apps/api`.
