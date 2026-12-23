# Cloud agent work in the live view

Issue: PROJ-1184 · Report: `plans/cloud-agent-handoffs/reports/04-cloud-agent-work-in-the-live-view.md`

## Objective

The Agents page shows work held by cloud agents, truthfully and apart from the agents 876 can observe. Follow D06.

## Scope

- `src/app/(app)/agents/page.tsx`, `src/features/agents/agents-page.tsx`
- New files in `src/features/agents/handoffs/`
- New routes `src/app/api/work-handoffs/route.ts`, `[handoffId]/close/route.ts`, `[handoffId]/key/revoke/route.ts`
- `apps/api/src/modules/agent-sessions/` list, for step 1 only
- The dev gallery, if it has a section for agent cards

Read `.agents/rules/ui-design.md` and `.agents/rules/frontend/index.md` first.

## Requirements

### 1. No duplicates

Sessions whose runtime provider is `handoff` are left out of the live list of agent sessions, the running counts and the Fleet board, because the handoff group shows them. They stay in the ended and all lists, in Run history and at their own address. Do this in the API for the `live` state, not by filtering in the page. Check who else reads the live list (`countActiveAgentSessions`, `listActiveAgentSessions`, the CLI board) and say in the report what each now shows.

### 2. Data

The page loads open handoffs, plus those closed in the last 24 hours, with the sessions. `GET /api/work-handoffs` uses the same access check as `src/app/api/agent-sessions/route.ts`. Refresh every 30 s with `useLiveSnapshot`, as the sessions do. The project filter applies to both lists, and the harness filter matches the handoff's harness. A failure to load handoffs shows its own message and does not hide the sessions.

### 3. Group

Heading "Working outside 876", below the sessions of the current user and shown only when there is something in it. When there are handoffs and no local sessions, do not show "No agents running."

```
Working outside 876
┌───────────────────────────────────────────────────────┐
│ [mark] Claude Duet · Handoffs to cloud agents     ⋯   │
│ Phase 2 of 4 · Progress API for cloud agents          │
│ Running the tests                                     │
│ Updated 6 min ago                                     │
│ ● ◐ ○ ○                                               │
└───────────────────────────────────────────────────────┘
```

Use the card, badge and spacing that `AgentPresenceCard` uses, and `HarnessMark` for the mark. Add marks for `claude-duet` and `codex-cloud` if the lookup has none; reuse the parent product's mark. Opening the card shows every item: number, title, Issue key as a link, state, message, time and pull request link.

| Handoff | Status text | Tone |
| --- | --- | --- |
| Nothing started, key active | Waiting for the first update | neutral |
| An item working, contact under 2 h ago | Updated 6 min ago | neutral |
| An item working, contact 2 h ago or more | No update for 2 h | warning |
| An item blocked | Blocked: the message | negative |
| No key | No updates expected | neutral |
| Key expired or revoked, still open | Reporting has stopped | warning |
| Closed as finished | Finished 20 min ago, ready for review | positive |
| Closed otherwise | Closed 20 min ago | neutral |

Never use "running", "live", "online" or a pulsing dot. Blocked wins over the time. Put this table in one pure function, `handoffStatus(handoff, now)`.

Item states in words, not colour alone: Waiting, Working, Blocked, Finished, Released.

### 4. Actions

The menu has "Stop reporting" (revoke the key) and "Close handoff". Both ask for confirmation with the kit's overlay:

- Stop reporting: "Claude Duet can no longer send updates. Its work is not stopped."
- Close handoff: "Unfinished phases can be given to someone else. This does not stop Claude Duet."

Show them only to people who can manage delivery, and check the same permission in the route. Hidden buttons are not authorization.

### 5. Issue page

Where an Issue shows who is working on it, show "With Claude Duet" and the last message for a Brief in an open handoff. Find the existing component; if there is none, leave this step out and say so in the report.

## Constraints

- Phone and desktop, dark and light, keyboard and screen reader.
- Tokens and kit components only; `no-arbitrary-values.test.ts` must pass.
- Never show or send the key. The last four characters are enough to recognise it.
- Do not open a signed-in browser.

## Out of scope

Creating a handoff from the web app. Changes to the cards of local agents.

## Verification

- `handoffStatus`: every row of the table, with 119 and 120 minutes.
- Page: group present, group absent, handoffs without sessions, handoff request failed, both filters.
- API list: a handoff session is not in `live`, and is in `all`.
- Actions: confirmation, success, failure, no permission in the page and in the route.

```bash
pnpm exec vitest run --config vitest.config.ts src/features/agents src/app/api/work-handoffs src/app/api/agent-sessions
pnpm --filter @876/projects-api exec vitest run src/modules/agent-sessions
pnpm exec tsc --noEmit
pnpm exec eslint src/features/agents src/app/api/work-handoffs
```

## Deliverables

- The code and tests
- The report, with screenshots at 390 px and 1280 px if they could be taken
