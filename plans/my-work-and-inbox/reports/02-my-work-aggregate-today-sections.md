# Report: My Work aggregate with Today sections

Issue: PROJ-875 · Brief: `briefs/02-my-work-aggregate-today-sections.md`

## Summary

`GET /my-work` now returns the Today sections (needsYou, inProgress, delegated, due, agenda, completedToday), a state for every section, and a seven-value agent state on each delegated Issue. The `subject` parameter is accepted and refused unless it is the caller. No screen, layout or style changed.

## Changes

- **Subject (D10 seam).** `subject` query parameter; anything other than the caller returns `projects/forbidden`. SDK `myWork.retrieve` takes `options.subject`.
- **Section states.** One map, `sectionStates`, holds `ok | empty | not_configured | unavailable` for every section, old and new. A map was chosen over a field inside each section because `upcomingEvents` and `dueReminders` are bare arrays that current screens read. Module off gives `not_configured`; a failed query gives `unavailable` (never an empty zero), with the error in `sectionErrors`.
- **Agent state (D07).** The resolver is `resolveAgentWorkState` in `agent-sessions/agent-session.work-state.ts`. Freshness is not recomputed: it uses the execution ids that `listActiveAgentSessions` returns, the call the agent-sessions module already owns and Live View uses (`isActiveAgentSession` in the SDK). The same call also feeds the existing agent-work section.
- **Today sections.** `delegated` (Issues on Runs I created, newest Run per Issue, ordered by what needs a person first), `due` (assigned to me, overdue then due within 7 days), `agenda` (today and tomorrow in my time zone, events and reminders), `completedToday` (Issue `closed` events by me or by an Execution on a Run I created, since my local midnight), `inProgress` (assigned, started category), `needsYou` (count only).
- **Time zone.** From the personal `calendar.personalDisplay` preference, UTC when unset.
- The agenda is filtered to readable projects in the controller, like `upcomingEvents`.

## Agent state mapping

| Source                                                                                    | agentState                                       |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Latest Execution `queued`, or `running` with fresh presence                               | running                                          |
| Latest Execution `running`, not in the fresh set                                          | stale                                            |
| Open Decision (proposed, `open-question` or `OPEN:`) on a live Run                        | needs-approval                                   |
| Latest Execution `failed`, `killed`, `interrupted`, `quota-exhausted`; or Run `failed`    | failed                                           |
| Run `completed` less than 7 days ago and its Issue's latest `closed` event is by an agent | ready-for-review                                 |
| Run `canceled`                                                                            | canceled                                         |
| Execution waiting on input                                                                | not modelled, so `needs-input` is never returned |

## Changed files

SDK: `sdk/src/types.ts`, `contracts.ts`, `index.ts`, `resources/my-work.ts`, `resources/my-work.test.ts`.
API: `calendar.{controller,repository,schemas,serializers,service}.ts`, new `calendar.my-work-today.ts`, new `agent-session.work-state.ts`, `agent-sessions/index.ts`.
Tests: `calendar/__tests__/{calendar,my-work.repository,calendar.my-work-today}.test.ts`, `agent-session.work-state.test.ts`, and two web test fixtures (`home-dashboard.test.tsx`, `my-work-sections.test.tsx`) that build a `MyWork` value.

## Verification

See the pull request for pasted output.

## Deviations

- Section states are one map, not a field per section (reason above).
- Phase 1 still renders the old sections, so none were deleted.
- Two existing tests in `calendar.test.ts` were stale (module flags missing `goals`, Goal repository not mocked); they now pass.

## Known limitations

- `needs-input` has no data source in the Run or Execution model.
- `needsYou.count` counts delegated Issues waiting on me (needs-approval, needs-input). Inbox items join it when Phase 5 fills the section.
- `agenda` omits events that already ended today (it reuses the upcoming-events set).
- The agent-closed check reads the Issue's latest `closed` event; an Issue reopened and closed by a person drops out.
