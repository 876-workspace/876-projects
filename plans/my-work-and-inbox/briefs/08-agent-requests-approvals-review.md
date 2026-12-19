# Add agent requests, approvals and change requests to My Work

Issue: PROJ-881 · Plan: My Work and Inbox overhaul, Phase 8 · Worker: Duet

## Objective

From a Delegated row or an agent Inbox item a person can:

- send a request to the agent
- approve or reject a Projects approval
- review a finished Run and request changes

This follows D08. There is no process control.

## Current code

- Decisions and `decisionApproval` (`apps/api/prisma/schema/delivery.prisma:1399`).
- `delivery.decision-inbox.ts`.
- The delegate flow (`delegate.start` workflow, `apps/api/src/modules/delivery/`).
- MCP tools in `mcp/`.

## Target

1. **Agent sheet**: an inspector `Overlay`, which is a sheet on the phone and a side panel on desktop. It shows the state badge, the last report summary, links to the Run, Issue and report, and actions that depend on the state.
2. **Request**: an Issue comment with `kind: 'agent-request'`, addressed to the Run. The MCP `projects_context` handoff section lists unread requests for the agent's Run. The UI says "Sent to the agent".
3. **Approve or reject**: resolve the Decision through the existing endpoint. The matching Inbox item is done automatically.
4. **Request changes** on ready-for-review: the person types what to change, and Projects reopens the Issue and starts a new Run through the existing delegate flow with that text as the task. If starting a Run needs an orchestrator or machine the web app can't reach, create the Run queued and report that.

## Adaptive components

Build on the adaptive layer in `src/design-system/adaptive/` (D16; Projects adaptive layer plan, Phase 6):

- **Agent sheet**: `Overlay` with `intent="inspector"` (`overlay/`), which is a sheet on phones and a docked side panel on desktop (`DockHost`); state-dependent actions are `OverlayHeaderAction`s or `PageAction` descriptors.
- **Request, approve, reject and request changes**: `Overlay` with `intent="form"` or `intent="confirm"`; forms use `FormActions` and `useUnsavedChanges` (`form/`).

## Tests

Actions shown by state, request comment creation and its MCP listing, the approval auto-done, and the change request creating a new Run.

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
