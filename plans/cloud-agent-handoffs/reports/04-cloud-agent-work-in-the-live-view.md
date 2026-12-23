# Cloud agent work in the live view report

## Summary

The Agents page has a group, "Working outside 876", for work that cloud agents hold. Each card says what the agent last reported and how long ago, and never that it is running. People who can manage delivery can stop its reporting or close the handoff. An Issue says which cloud agent has it.

## Changes

- **No duplicates:** the API leaves sessions with provider `handoff` out of the live list, the running count and the Fleet board. They stay in the ended and all lists, in Run history and at their own address.
- **Data:** `GET /api/work-handoffs` gives open handoffs and those closed in the last 24 hours. The page loads them with the sessions and refreshes both every 30 seconds. Either list can fail without hiding the other.
- **Group:** below your own sessions and above those of others. The card opens to every item with its state, message, time, Issue and pull request.
- **Status:** `handoffStatus(handoff, now)` holds the whole table of the Brief.
- **Actions:** "Stop reporting" and "Close handoff", each with a confirmation. The routes check `delivery.manage` themselves.
- **Issue page:** "With Claude Duet" and the last message, above the Runs.
- **Marks:** Claude Duet and Codex cloud keep their own names and use the marks of Claude Code and Codex.

## Who reads the live list

| Reader | What it shows now |
| --- | --- |
| Agents page, Home, Runs page | No handoff sessions among the live ones. Only the Agents page shows the handoff group |
| `countActiveAgentSessions`, the running-agents metric | Handoff sessions are not counted |
| `listActiveAgentSessions`, "agent work" in My work | An Issue held only by a cloud agent is not listed as agent work. It stays in the assigned and created lists |
| `eight76` board, from `state=live` | No handoff sessions |
| Fleet board | None. These sessions have no machine, and the query now leaves them out by provider too |
| Fleet queue page, from `state=all` | None, because it places sessions by machine |
| Agents page with the state filter on All or Ended | Handoff sessions are listed, never as live |

## Changed files

- `.changeset/cloud-agent-live-view.md`
- `apps/api/src/modules/agent-sessions/agent-session.repository.ts`
- `apps/api/src/modules/agent-sessions/agent-session.service.test.ts`
- `apps/api/src/modules/agent-sessions/agent-session.service.ts`
- `apps/api/src/modules/execution-requests/execution-request.service.ts`
- `apps/api/src/modules/work-handoffs/__tests__/work-handoffs.integration.test.ts`
- `apps/api/src/modules/work-handoffs/__tests__/work-handoffs.lifetime.integration.test.ts`
- `apps/api/src/modules/work-handoffs/work-handoffs.repository.ts`
- `apps/api/src/modules/work-handoffs/work-handoffs.schemas.ts`
- `plans/cloud-agent-handoffs/reports/04-cloud-agent-work-in-the-live-view.md`
- `plans/cloud-agent-handoffs/runbook.md`
- `sdk/src/shared/ai-branding/identity.test.ts`
- `sdk/src/shared/ai-branding/identity.ts`
- `sdk/src/work-handoffs.ts`
- `src/app/(app)/agents/page.tsx`
- `src/app/(app)/issues/[issueRef]/_components/issue-detail-data.tsx`
- `src/app/(app)/issues/[issueRef]/_components/issue-handoff-data.test.tsx`
- `src/app/(app)/issues/[issueRef]/_components/issue-handoff-data.tsx`
- `src/app/api/_lib/error-status.ts`
- `src/app/api/work-handoffs/[handoffId]/close/route.ts`
- `src/app/api/work-handoffs/[handoffId]/key/revoke/route.ts`
- `src/app/api/work-handoffs/route.test.ts`
- `src/app/api/work-handoffs/route.ts`
- `src/features/agents/agents-page.handoffs.test.tsx`
- `src/features/agents/agents-page.tsx`
- `src/features/agents/handoffs/handoff-actions.tsx`
- `src/features/agents/handoffs/handoff-card.test.tsx`
- `src/features/agents/handoffs/handoff-card.tsx`
- `src/features/agents/handoffs/handoff-fixture.ts`
- `src/features/agents/handoffs/handoff-group.tsx`
- `src/features/agents/handoffs/handoff-items.tsx`
- `src/features/agents/handoffs/handoff-status.test.ts`
- `src/features/agents/handoffs/handoff-status.ts`
- `src/features/agents/handoffs/handoff-step-mark.tsx`
- `src/features/agents/handoffs/use-work-handoffs.ts`
- `src/features/agents/presence/adapter.ts`
- `src/features/agents/presence/identity.ts`
- `src/features/agents/presence/use-ticking-now.test.tsx`
- `src/features/agents/presence/use-ticking-now.ts`
- `src/lib/client/index.ts`
- `src/lib/client/work-handoffs.ts`

## Verification

Run on this phase's branch.

| Check | Result |
| --- | --- |
| `pnpm exec vitest run --config vitest.config.ts src/features/agents src/app/api/work-handoffs src/app/api/agent-sessions` | 411 passed in 33 files |
| `pnpm --filter @876/projects-api exec vitest run src/modules/agent-sessions` | 217 passed in 7 files |
| `pnpm exec tsc --noEmit` | No errors |
| `pnpm exec eslint src/features/agents src/app/api/work-handoffs` | No errors. One older error is fixed, see Deviations |
| `no-arbitrary-values.test.ts` and the Issue page tests | Passed |
| Handoff database tests, against a local PostgreSQL 16 | 130 passed in 5 files. They cover the live and all lists, the running count and `closedAfter` |
| Typecheck of the API, SDK, CLI and MCP | No errors |
| Access matrix, database suite | 3 passed, 2 failed, as in the phases before. No handoff route is reported |
| Screenshots at 390 px and 1280 px | Not taken. This work was not to use a browser |

The tests cover every row of the status table with 119 and 120 minutes, the group present and absent, handoffs without sessions, each list failing alone, both filters, and both actions with confirmation, cancel, success, failure and no permission in the page and in the routes.

## Deviations

- The API's list of handoffs has a new filter, `closedAfter`. Without it, a handoff that was made long ago and closed today could fall outside the newest 100.
- The Brief's table does not cover the time between two items. The card then shows the time since the last update, as it does while an item is in work.
- "Blocked" also wins over an expired or revoked key, because it is what needs a person first.
- With the state filter on Ended, the group shows only closed handoffs. "Mine" shows only handoffs you created. The Brief names neither.
- The state filter on All lists the agents' own sessions as well. They are never shown as live there, which needed one line in the session adapter.
- The dev gallery has no section for agent cards, so nothing was added to it.
- One older ESLint error in `use-ticking-now.ts` is fixed, because the Brief's command covers that folder. The clock counts as before, and a test covers it.

## Known limitations

- The cards have not been seen on a screen. Check them at both widths, in dark and light.
- The card says "Phase 2 of 4" by position in the handoff. A handoff of phases 3 and 4 shows "Phase 1 of 2".
- An Issue page reads up to 100 open handoffs of the organization to find its own.
- Older failures outside the Brief's commands are unchanged: five in `calendar.test.ts` and one in `credential.test.ts`. They fail the same way without this phase.

## Follow-up actions

- Look at the Agents and Issue pages on a phone and a desktop before the merge to `main`.
