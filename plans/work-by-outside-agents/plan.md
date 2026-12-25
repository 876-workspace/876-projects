# Work by agents outside 876

Issues: PROJ-1386, PROJ-1387, PROJ-1388, PROJ-1389
Goal: Agent and fleet defect repairs

## Summary

Personal and cloud agents deliver through GitHub and often never report to 876. Their handoffs stay open after the work ships, their phases name the wrong Issue, and a pull request made without a handoff is not visible at all. 876 will read the state of this work from Issues and pull requests instead of waiting for a report.

## Verified current state

- A handoff item changes only when the agent calls the reporting API. On 2026-12-25 seven handoffs were open, four of them shipped in full.
- `placeBrief` stores the first Issue of the Brief's phase, else the Run's Issue. The plan import links no phase to an Issue, so every item named the Run's.
- `extractPlanPhaseNames` takes the second table column as the phase name.
- `externalWorkerHarnessSchema` knows `codex-cloud` and `claude-duet` only.
- The GitHub connection stores every pull request in `CodePullRequest`, with its branch, state and checks. All of them come from two GitHub accounts.

## Decisions

- [Where the state of outside work comes from](decisions/D01-state-from-issues-and-pull-requests.md)
- [How an outside agent is named](decisions/D02-naming-an-outside-agent.md)

## Phases

| Phase | Name | Issue | Starts after | Brief |
| --- | --- | --- | --- | --- |
| 1 | Handoff state, phase Issues and agent identity | PROJ-1386 | None | `briefs/01-handoff-state-and-identity.md` |
| 2 | Outside pull requests in the live view | PROJ-1389 | 1 | `briefs/02-outside-pull-requests.md` |

Phase 1 also delivers PROJ-1387 and PROJ-1388.

## Risks

- **A worker's pull request shown as outside work.** Phase 2 leaves out every branch and pull request that a Run, Execution or development link names, and tests it.
- **An Issue closed for another reason.** It finishes the handoff item too. The item says that its Issue is done, not that the agent did it.

## Verification

Each Brief lists its tests. The orchestrator reads the live view after the release.
