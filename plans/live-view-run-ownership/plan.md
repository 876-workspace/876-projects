# One owner and one card for a Run

Issue: PROJ-1385
Goal: Agent and fleet defect repairs

## Summary

When a Run passes from one orchestrator to another, the earlier sessions stay open as equal owners. The live view then repeats the Run once for each of them.

## Current behaviour

- `updateExecutionIfStatus` in `apps/api/src/modules/delivery/delivery.repository.ts` ends the earlier top-level sessions of a Run, but only when a queued session starts.
- An orchestrator that a hook registered earlier joins the Run through `start` in `agent-session.service.ts`. That path moves the session and ends nothing. The workers stay under the earlier session.
- `agents-page.tsx` and Home draw one card for each top-level session.

## Approach

| Phase | Name | Brief |
| --- | --- | --- |
| Phase 1 | Run ownership and the live card | `briefs/01-run-ownership-and-live-card.md` |

An orchestrator that names an Issue takes over its Run. The view also groups by Run, so a session that is still at work never adds a second card.

## Out of scope

- The live view data format (PROJ-1376), which another plan builds.
- A new look for the card.
