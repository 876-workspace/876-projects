Target: new page. No existing page found for this subject.
Unit key: `concept:apps/api/run-step-progress`. Kind: `concept`.
Summary: When a Run step moves to running or completed, and why a held step does not move.

# How Run steps move with the work

Run steps move on their own as the work does.

| Event                                        | Effect on the step                                      |
| -------------------------------------------- | ------------------------------------------------------- |
| A worker starts on a Brief                   | The Brief's step moves from planned or ready to running |
| A pull request linked to a phase Issue opens | The phase's steps move from planned or ready to running |
| Every Issue of the phase is Done             | The phase's steps move to completed                     |
| A worker's result is accepted                | The Brief and its step are completed                    |

A pull request that only relates to an Issue does not move a step. There is no in-review status, so an open pull request shows as running.

A step with several phase Issues completes only when all of them are Done, however each one was closed. Steps of a canceled or failed Run are not completed.

A held step is never moved by these events. A held, blocked, completed or canceled step is never moved to running.

## Limits

- A pull request with no link to a phase Issue moves nothing. The worker start moves the step.
- An Issue that was already Done when its phase was imported does not complete the step.
- Reopening a phase Issue does not reopen a completed step.

## Sources

- `apps/api/src/modules/delivery/delivery.status-cascade.ts`
- `apps/api/src/modules/development-links/development-links.webhook.ts`
- `apps/api/src/modules/issues/issues.service.ts`
- `apps/api/src/modules/delivery/delivery.execution-service.ts`
