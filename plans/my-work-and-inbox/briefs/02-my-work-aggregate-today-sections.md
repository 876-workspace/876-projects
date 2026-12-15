# Extend the My Work aggregate with Today sections and section states

Issue: PROJ-875 · Plan: My Work and Inbox overhaul, Phase 2 · Worker: Duet

## Objective

`GET /my-work` returns everything the Today view needs in one call, with a state on every section and agent states from the shared presence resolver. This follows D06, D07, D10 and D13.

## Current code

- API: `apps/api/src/modules/calendar/calendar.routes.ts:105` (`/my-work`), `calendar.service.ts` (`toMyWorkIssue` around line 1208) and `calendar.repository.ts`. Tests are in `apps/api/src/modules/calendar/__tests__/my-work.repository.test.ts`.
- SDK: `sdk/src/resources/my-work.ts`, and `myWorkSchema` and `SerializedMyWork*` in `sdk/src/types.ts`.
- Agent work through Runs: `plans/projects-insights/decisions/D04-agent-work-through-runs.md`.
- Presence: find the code Live View and the fleet board use to decide "running" and "stale". Start with `grep -rn "stale\|presence" apps/api/src/modules/{delivery,agent-sessions,harness-sessions}`. Report where it lives.

## Target

1. **Subject and access.** Add a `subject` user id parameter. Allow it only when it equals the session user, and reject anything else with `projects/forbidden` (D10 seam).
2. **Sections and state.** Every section gets `state: 'ok' | 'empty' | 'not_configured' | 'unavailable'`. A turned-off module gives `not_configured`.
3. **New sections**:
   - `needsYou`: count only. Phase 5 fills the items.
   - `inProgress`: started category.
   - `delegated`: Issues on Runs I created. Each item carries `agentState`, one of `running | needs-input | needs-approval | failed | stale | ready-for-review | canceled`.
   - `due`: overdue, and due within 7 days.
   - `agenda`: today and tomorrow, from the existing events and reminders.
   - `completedToday`: by me, or by an Execution on a Run I created, between my local midnight and now. The timezone comes from my preference, falling back to UTC.
4. **Agent state mapping**:

| Source | agentState |
| --- | --- |
| Execution `queued` or `running`, fresh presence | running |
| Non-terminal Execution, presence expired | stale |
| Open Decision on the Run needing me | needs-approval |
| Execution waiting on input (if the model has it; otherwise omit and report) | needs-input |
| Latest Execution `failed`, `killed`, `interrupted` or `quota-exhausted` | failed |
| Run complete, Issue closed by agent, completed less than 7 days ago | ready-for-review |
| Run canceled | canceled |

Use the shared resolver for fresh and expired presence. If it exists only in web code, move it into the API module that owns presence and change both callers.

5. Keep the existing sections that Phase 1 still renders. Delete any the new shape replaces, and update every caller.

## Tests

- Repository and service tests for each section and each agentState row.
- The subject refusal.
- `not_configured` for Goals off.
- The SDK schema parse.

## Constraints

- Work on branch `feat/my-work-and-inbox` (stacked phase branch `feat/my-work-and-inbox-<phase-slug>`), one PR into `feat/my-work-and-inbox`. Do the work yourself; never delegate to Claude Code or another agent.
- Read `plan.md` and every Decision in `decisions/` first. Decisions win over this Brief if they disagree; say so in the report.
- pnpm only. Pre-launch: no compatibility aliases, re-exports, deprecated routes or version fields.
- Search for an existing owner before adding a helper, component or contract.
- Prisma changes are additive only (dev and prod share one database).
- Conventional commits. No AI attribution trailers.

## Verification

Run and paste real output:

- the vitest files you added or changed, by path
- `pnpm --filter @876/projects typecheck`
- `pnpm --filter @876/projects-api typecheck`
- `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json`
- `pnpm lint` on the changed files

UI phases also attach 390 px and 1440 px screenshots, light and dark, of every changed page.

## Deliverables

`plans/my-work-and-inbox/reports/<this brief file name>`, with these sections:

- Summary
- Changes
- Changed files
- Verification table
- Deviations
- Known limitations
