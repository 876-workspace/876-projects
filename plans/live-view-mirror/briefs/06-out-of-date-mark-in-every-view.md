# Out of date mark in every view

Issues: PROJ-1806. Report: `reports/06-out-of-date-mark-in-every-view.md`. Follow D05.

## Objective

Nobody reads old details as current, in the web app, on the command line or through the agent tools.

## Scope

- `sdk/src/types/live-records.ts`, `sdk/src/resources/live.ts`, `sdk/src/live-text.ts`
- `apps/api/src/modules/agent-sessions`: `live-record.mapper.ts`, `live-record.repository.ts`, `live-record.service.ts`
- `apps/api/src/modules/delivery/delivery.agent-notifications.ts`
- `src/features/agents/presence`, `src/features/home`
- `cli/src/live-command.ts`, `cli/src/daemon/fleet-command.ts`, `cli/src/integration/doctor.ts`

## Target design

1. **Record.** `LiveSession` gets

   ```ts
   /** Since when its details are old; null while they are current or it does not run. */
   out_of_date: { since: number; reason: 'not-confirmed' | 'unreadable' } | null
   todo_state: 'synced' | 'by_hand' | 'out_of_date' | 'none' | 'unsupported'
   ```

   `since` is the older of the two times of confirmation that apply. A session whose tool keeps no list is judged by its activity alone. A session with a list by hand is judged by its process alone, and `by_hand` says what it is.
2. One function `outOfDate(columns, now)` beside `liveState` decides. It holds for sessions in the state running only.
3. **Changes.** Time alone makes a session old. `changesSince` in `live-record.service.ts:915` already handles that for health through `healthAt`; do the same here.
4. **Web.** In place of the activity line, a card and a row show "Out of date since 23:38", with the day when it was not today, in the style that a stalled row has now. The to-dos stay visible with the same words above them. Use components and colours that exist. Nothing moves when the mark comes or goes. Take pictures in light and dark, wide and phone.
5. **Command line and agent tools.** `eight76 live`, `eight76 fleet board` and the text of the live record say the same words. `eight76 doctor` lists the sessions of this machine that are old or refused, with the error code from `daemon status`.
6. **Notice.** After ten minutes the person of the session gets one entry in the inbox, of the new kind `agent.out-of-date`: "An agent's details are out of date", with the name of the work, the machine and since when. It is in `AUTO_DONE_KINDS`, so it goes when the session is confirmed again or ends. One for each session and period. Use the run that makes `agent.stale` today.
   When a machine sends nothing at all, its sessions share one entry about the machine.

## Tests to write

| Case | Expected |
| --- | --- |
| Confirmed 179 and 181 seconds ago | Current, and out of date |
| Ended, queued and waiting sessions | No mark for the first two; a waiting one is confirmed like others |
| Agent without a list, confirmed activity | Current |
| No write at all between two polls of `changes` | The record comes when it becomes old |
| Six sessions of one machine that went offline | One entry |
| Confirmed again after the entry | The entry is done |

## Constraints

- The owner designs the live view. No other change of its look.
- Use the thresholds of `sdk/src/session-states.ts`.

## Acceptance criteria

- [ ] No view shows an activity of a running session that was not confirmed for three minutes.
- [ ] The pictures are in the pull request for the owner.

## Verification

The tests of `agent-sessions`, `delivery`, `src/features/agents`, `src/features/home` and `cli`, and the typecheck of all packages.

## Order of the release

`todo_state` is a closed list in the client of today (`sdk/src/resources/live.ts`), so an old web app fails on a new value. Make it an `openEnum` like its neighbours, and release the web app before the API sends the new values.

## Changes the owner approved on the pictures

The owner saw the pictures on 2027-01-02 and approved the mark with two changes:

1. An open card says "Out of date since" once, in the activity line. Take out the second line above the to-dos. Where a view shows the to-dos without that activity line, the words stay above them.
2. Nothing in an old card looks live. The to-do in progress keeps its place and weight, with a still icon and no spinner. Its live text, such as "Running tests" and "Running" at the right, is not shown. The same holds for each worker that is out of date, and not for a worker beside it that is current.

The stage, such as "Implementing", stays green. Nothing else of the look changes. Test both changes at the level where the view decides them, and take the four pictures again.


## A repair from the review

Only Claude Code is mirrored in the first release. For a session of another tool nothing ever confirms the activity or the list, so `outOfDate` marks each one without a list from its start and puts an entry in the inbox. A chat of such a tool that is observed is heard every 5 minutes (`AGENT_PROCESS_HEARTBEAT_MS`), so the limit of 3 minutes marks it for 2 of every 5.

1. `sdk/src/session-states.ts` gets `MIRRORED_HARNESSES`, now with `claude-code` alone. Phase 5 adds the others. Its spelling follows `normalizeHarnessKey` or the function the API uses already for a harness.
2. `FreshnessColumns` gets the harness of the session, from the binding, else from the session, in each place that fills it.
3. A session of a harness outside that list is judged by its process alone, with the limit `AGENT_PROCESS_STALE_MS` for every authority. Without a process of its own (a sub-agent) it takes no mark. Its activity line shows while it was written within `SESSION_STATE_OLD_AFTER_MS`, as now.
4. A Claude Code session that was never confirmed still counts from its start. That is the fault this plan is about.
5. An unknown harness is treated as not mirrored.

Tests: a Codex worker without a list heard 4 minutes ago (no mark), one heard 12 minutes ago (mark), a Codex sub-agent (no mark), a Claude Code session never confirmed (mark), and no inbox entry for the first.

