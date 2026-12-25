# Live agent list and compact live view

Issues: PROJ-1084, PROJ-1086 · Goal: Agent and fleet defect repairs

## Summary

Two of the ten fixes collected in PROJ-1166 are on no branch that will reach `main`. This plan redoes them on `feature/low-friction-agent-launches`. The branch `fix/agent-and-fleet-repairs` is not merged.

## Current behaviour

- `mapSession` in `apps/api/src/modules/agent-sessions/agent-session.mapper.ts` sends every Run step on a root session. A worker gets a step only when its own `stepId` is set, even if its Brief names one.
- `list` in `agent-session.service.ts` returns those steps for every session, so the response grows with each session and shows `planned` for delivered phases.
- No API route, command or MCP operation returns only the running orchestrators with their workers. `session.list` in `mcp/src/agent-session-tools.ts` prints a tree, but reads the full list.

## Approach

| Phase | Name | Brief | Depends on |
| --- | --- | --- | --- |
| Phase 1 | Run steps in session reads | `briefs/01-run-steps-in-session-reads.md` | None |
| Phase 2 | Compact live view | `briefs/02-compact-live-view.md` | Phase 1 |
| Phase 3 | Live view guide | `briefs/03-live-view-guide.md` | Phase 2, merged |

Phases 1 and 2 change the same service, so they run one after the other in one worktree.

## Out of scope

- The other fixes from `fix/agent-and-fleet-repairs`. Six are on the launches branch, and the review of 25 December found #506 and #510 replaced.
- The look of the web live view.
- `replacedBy` on sessions.

## Risks

- Phases 6 to 12 of the launches plan can change the same session files. Merge the launches branch before each phase and again before the pull request.

## Verification

Each Brief lists its tests. The orchestrator runs the API, SDK, CLI and MCP type checks before the pull request.
