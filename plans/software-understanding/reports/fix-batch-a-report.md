# Fix Batch A: PROJ-97, PROJ-125 (and PROJ-124), PROJ-126

## Outcome

Complete for all in-scope code and unit tests across PROJ-97 (Goal summaries), PROJ-125 (agent logo in activity history; PROJ-124 assessed as a duplicate for the orchestrator to verify and close), and PROJ-126 (duplicate time navigation). All 18 scoped API and web test files (262 tests total) pass. No files outside the allowed scope were edited, and nothing was committed, pushed, built, or deployed. Full `tsc --noEmit` typecheck could not complete on this machine due to memory constraints (~2.5 GB available RAM; API typecheck exited 134 with JS heap OOM and web typecheck queued below the 2560 MB heavy-runner threshold), and `docs.check` was refused by the delegated credential's project scope.

## Work performed

### PROJ-97 — Goal summaries

- **Context & root cause:** `projects_read` for `PROJ-97` was unavailable under the brief-scoped delegated credential, so investigation proceeded from the title, git history, and code. Commit `334a6474` (PROJ-98, Nov 22 2026) had already fixed the primary save-path schema omissions in `goal-details.schemas.ts`, `src/app/api/goals/route.ts`, and `src/app/api/goals/[goalId]/route.ts`, and `GoalForm`, `GoalDetailView`, and `GoalListData` already read/write `goal.summary`. Four remaining bugs broke Goal summaries in the API and shared UI:
  1. `cloneGoal` in `apps/api/src/modules/work-structure/goal-details.service.ts` omitted `summary: source.goal.summary`, silently dropping Goal summaries whenever a Goal was cloned.
  2. `updateGoal` in `apps/api/src/modules/work-structure/work-structure.service.ts` passed `body.summary` through untouched instead of trimming whitespace and converting whitespace-only strings to `null` like `createGoal`.
  3. Shared `GoalDetail` (`src/features/projects/goal-detail.tsx`) and `GoalList` (`src/features/projects/goal-list.tsx`) did not display `goal.summary`.
  4. `CloneGoalForm` (`src/features/projects/components/clone-goal-form.tsx`) omitted `Summary` from its description of copied fields.
- **Fix:**
  - Passed `summary: source.goal.summary` in `cloneGoal`.
  - Normalized `summary` (`body.summary?.trim() || null`) in `updateGoal` when `body.summary !== undefined`.
  - Rendered `goal.summary` in `GoalDetail` below the heading and in `GoalList` desktop rows (preserving `goal.key`) and mobile subtitles (when present).
  - Updated `CloneGoalForm` helper copy to list summary among copied fields.
  - Added API route and service tests covering summary cloning, whitespace trimming/clearing on update, and cross-organization tenant isolation (`org_2` cannot read, update, or clone `org_1`'s Goal), plus web unit tests covering `GoalList`, `GoalListData`, `GoalDetail`, and `GoalLayoutForm`.

### PROJ-125 (and PROJ-124) — Agent logo in activity history

- **Context & root cause:** `AiBrandIcon` (`src/ai/branding/react/ai-brand-icon.tsx`) and `resolveExecutionAttribution` (`src/features/delivery/lib/execution-attribution.ts`) were already used in agent presence rows (`AgentRow`), `DeliveryAuthor`, and `AgentAttribution`, but none of the six activity history surfaces rendered agent brand logos:
  - Issue Overview timeline (`IssueComments` / `IssueDetailData`) loaded `agentLabels` as strings only and dropped icon keys.
  - Issue Activity tab (`IssueActivityData` / `IssueActivityTimeline`) did not resolve `agex_` executions at all, falling back to `"An agent"`.
  - Run activity history (`ActivityTimeline`) called `resolveExecutionAttribution` for text labels only.
  - Project Activity union (`ProjectActivityData` / `ProjectActivityUnionView`) displayed raw `Agent · agex_...` without resolving execution attribution or logos.
  - Project Overview recent activity (`ProjectDetailData` / `ActivityList`) displayed `"An agent"` without execution attribution or logos.
  - Global Activity feed (`GlobalActivityData` / `ActivityFeed`) rendered text-only actor labels for agent posts and events.
- **Fix:**
  - Added pure attribution helper `src/features/projects/activity-agent.ts` reusing `resolveExecutionAttribution` (`@/features/delivery/lib/execution-attribution`) and `resolveAiIdentity` (`@876/projects/shared/ai-branding/identity`), preferring harness brand icons over model provider icons (matching `AgentAvatar`).
  - Added tenant-scoped server loader `src/features/projects/load-activity-agents.ts` (`loadActivityAgentMap`) deduplicating `agex_` IDs and calling `projects.delivery.executions.retrieve(orgId, id)` with graceful per-execution error handling.
  - Added inline icon component `src/features/projects/components/activity-agent-mark.tsx` (`ActivityAgentMark`, `data-slot="activity-agent-logo"`) rendering `AiBrandIcon` when an icon key resolves and falling back to `Terminal` for unknown agents.
  - Wired `loadActivityAgentMap` and `ActivityAgentMark` across all six activity history surfaces: Issue Overview timeline, Issue Activity tab, Run `ActivityTimeline`, Project Activity union, Project Overview `ActivityList`, and Global `ActivityFeed`.
  - Added unit tests covering all six surfaces, metadata/label icon fallback, unknown-agent fallback, and `loadActivityAgentMap` tenant isolation (`org_2` cannot resolve `org_1`'s execution ID).
- **PROJ-124 duplicate assessment:** `PROJ-124` could not be read via `projects_read` under delegated credentials, and `plans/software-understanding/runbook.md` already flags `PROJ-124` under "Check and close". Based on the Brief note and full coverage of every activity history surface in this codebase, `PROJ-124` appears to be a duplicate of `PROJ-125` for the orchestrator to verify and close.

### PROJ-126 — Duplicate time navigation

- **Context & root cause:** Confirmed against `/root/projects/876/packages/projects-hosted/src/extensions/entry.ts` (read-only):
  1. Cloud registers `hostedPages` with legacy redirects `{ from: '/time' }`, `{ from: '/time/approvals', segment: 'approvals' }`, `{ from: '/projects/:id/time' }`, and `{ from: '/projects/:id/finance' }`, while simultaneously registering a `hostedNavigation` entry `{ key: 'cloud-time-tracking', title: 'Time Tracking', href: '/x/time-tracking' }` and `hostedProjectTabs` for `time-tracking` (`Time`) and `project-finance` (`Finance`).
  2. Community's `PROJECTS_NAVIGATION` already includes `{ key: 'time', title: 'Time', href: '/time' }`, and `mergeNavigation` in `src/app-host/extension-registry.ts` only deduplicates by key collision. As a result, Cloud rendered both `Time` (`/time`) and `Time Tracking` (`/x/time-tracking`) in the desktop rail, mobile tab bar, mobile nav sheet, and command menu.
  3. On project pages, `buildProjectTabs` unconditionally emitted built-in `Time` (`/projects/:id/time`) and `Finance` (`/projects/:id/finance`) tabs alongside the hosted `Time` and `Finance` project tabs, producing duplicate tabs.
- **Fix:**
  - Added `src/components/shell/hosted-navigation.ts` (`mergeShellNavigation`), reusing `mergeNavigation` and `resolveHostedRedirect` from `@/app-host/extension-registry` to drop built-in navigation entries whose legacy `href` redirects to an `href` already supplied by `hostedNavigation`.
  - Switched `src/app/(app)/layout.tsx` to call `mergeShellNavigation(navConfig, hostedSlots.navigation, hostedSlots.pages)`, removing the duplicate `Time` entry across desktop rail, mobile tab bar, mobile nav sheet, and search while preserving Community `/time` untouched.
  - Updated `buildProjectTabs` and `ProjectTabs` in `src/app/(app)/projects/[projectId]/_components/project-tabs.tsx` to check `resolveHostedRedirect` against `hostedPages` (and `hostedProjectTabs` / `extensions`), suppressing built-in `/projects/:id/time` and `/projects/:id/finance` tabs whenever hosted project pages supersede them—even if access control hides the hosted tab for the current user (preventing fallback to a legacy route that redirects).
  - Added unit tests in `src/components/shell/hosted-navigation.test.ts` and `src/app/(app)/projects/[projectId]/_components/project-tabs.test.ts`.

## What was searched before adding helpers

- **AI branding & agent attribution:** Searched `src/ai/branding/**`, `src/features/delivery/lib/execution-attribution.ts`, `src/features/agents/presence/agent-row.tsx`, and `src/features/projects/issue-timeline.ts`. Reused existing `AiBrandIcon`, `resolveExecutionAttribution`, and `resolveAiIdentity` rather than introducing new icon maps or provider lookup logic; added only thin glue (`activity-agent.ts`, `load-activity-agents.ts`, `activity-agent-mark.tsx`) where activity surfaces lacked shared agent identity loading and inline rendering.
- **Hosted navigation & redirects:** Searched `src/app-host/extension-registry.ts`, `src/components/shell/**`, `sdk/src/product/navigation.ts`, and `/root/projects/876/packages/projects-hosted/src/extensions/entry.ts`. Reused `mergeNavigation`, `resolveHostedRedirect`, and `hostedProjectPageHref` directly; placed `mergeShellNavigation` in `src/components/shell/hosted-navigation.ts` because `src/app-host/**` is outside this Brief's allowed edit paths.
- **Goal summaries:** Searched `apps/api/src/modules/work-structure/**`, `src/app/api/goals/**`, `src/app/(app)/goals/**`, `src/features/projects/**`, and git history (`334a6474`) before touching Goal API services and shared views.

## Changes

### API (`apps/api/src/modules/work-structure/`)
- `apps/api/src/modules/work-structure/goal-details.service.ts` — copy `summary: source.goal.summary` in `cloneGoal`.
- `apps/api/src/modules/work-structure/work-structure.service.ts` — normalize `summary` (`body.summary?.trim() || null`) in `updateGoal`.
- `apps/api/src/modules/work-structure/__tests__/work-structure.routes.test.ts` — test Goal summary trimming on `PATCH`, summary preservation on `POST .../clone`, and second-organization isolation (`org_2` receives `404`).
- `apps/api/src/modules/work-structure/__tests__/work-structure.service.test.ts` — test `updateGoal` summary trimming/clearing to `null` and second-organization isolation.

### Web — PROJ-97 (Goal summaries)
- `src/features/projects/components/clone-goal-form.tsx` — update clone copy to mention summary.
- `src/features/projects/goal-detail.tsx` — render `goal.summary` below the Goal title.
- `src/features/projects/goal-list.tsx` — render `goal.summary` in desktop rows and mobile subtitles.
- `src/features/projects/goal-list.test.tsx`, `src/features/projects/components/goal-list-data.test.tsx`, `src/app/(app)/goals/[goalId]/_components/goal-detail.test.tsx`, `src/features/projects/components/goal-layout-form.test.tsx` — add Goal summary assertions.

### Web — PROJ-125 (Agent logo in activity history)
- `src/features/projects/activity-agent.ts` (new) — pure agent identity & brand icon resolution helper for activity views.
- `src/features/projects/load-activity-agents.ts` (new) — tenant-scoped server loader resolving `agex_` execution attribution.
- `src/features/projects/components/activity-agent-mark.tsx` (new) — shared inline brand logo mark with `Terminal` fallback.
- `src/features/projects/components/issue-comments.tsx`, `issue-comments-data.tsx`, `issue-comments-loader.tsx` — pass `agentActors` and render `ActivityAgentMark` on agent timeline entries.
- `src/app/(app)/issues/[issueRef]/_components/issue-activity.tsx`, `issue-detail-data.tsx` — load `agentActors` for both Issue Overview and Issue Activity tab and render `ActivityAgentMark`.
- `src/features/delivery/components/activity-timeline.tsx` — render `ActivityAgentMark` on agent/execution events in Run activity history.
- `src/features/projects/activity/project-activity-union-view.tsx`, `src/features/collaboration/components/activity-data.tsx`, `src/features/collaboration/components/activity-feed.tsx` — load `agentActors` for Project Activity union and Global Activity feed, replace raw `agex_` IDs with resolved agent names, and render `ActivityAgentMark`.
- `src/features/projects/overview/activity-list.tsx`, `project-overview.tsx`, `src/app/(app)/projects/[projectId]/_components/project-detail-data.tsx` — load `agentActors` for Project Overview recent activity and render `ActivityAgentMark`.
- `src/features/projects/components/activity-agent-logo.test.tsx` (new), `src/features/projects/components/issue-timeline.test.tsx`, `src/app/(app)/issues/[issueRef]/_components/issue-presentation.test.tsx` — tests for all six activity surfaces and tenant-scoped execution loading.

### Web — PROJ-126 (Duplicate time navigation)
- `src/components/shell/hosted-navigation.ts` (new) — `mergeShellNavigation` deduplicating legacy nav entries superseded by hosted page redirects + hosted nav items.
- `src/app/(app)/layout.tsx` — use `mergeShellNavigation` for shell navigation.
- `src/app/(app)/projects/[projectId]/_components/project-tabs.tsx` — suppress built-in project tabs whose paths are redirected by hosted pages.
- `src/components/shell/hosted-navigation.test.ts` (new), `src/app/(app)/projects/[projectId]/_components/project-tabs.test.ts` — unit tests for Community and Cloud navigation and project tabs.

## How it works now

- **Goal summaries:** Start at `apps/api/src/modules/work-structure/work-structure.service.ts` (`createGoal` / `updateGoal`) and `goal-details.service.ts` (`cloneGoal`). Both create and update normalize `summary` via `.trim() || null`, and cloning copies `source.goal.summary`. UI views (`GoalDetailView`, `GoalDetail`, `GoalListData`, `GoalList`) render `goal.summary` whenever present.
- **Agent logos in activity history:** Start at `src/features/projects/activity-agent.ts` and `src/features/projects/load-activity-agents.ts`. Server data loaders resolve `agex_` execution IDs scoped to `orgId` into `{ label, iconKey, iconName }` maps (`ActivityAgentIdentity`) and pass them to client activity components, which render `<ActivityAgentMark />` inline before agent actor names (falling back to metadata/label identity matching and then `Terminal`).
- **Time navigation deduplication:** Start at `src/components/shell/hosted-navigation.ts` (`mergeShellNavigation`, called from `src/app/(app)/layout.tsx`) and `buildProjectTabs` in `src/app/(app)/projects/[projectId]/_components/project-tabs.tsx`. In Community (no `hostedPages` / `hostedNavigation`), built-in `/time` and `/projects/:id/time` render normally. In Cloud, legacy entries whose `href` resolves through `resolveHostedRedirect` to a hosted page are suppressed so only the hosted Time navigation item and project tab appear.

## Verification

| Check | Command | Result | Status |
| --- | --- | --- | --- |
| API routes tests | `pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts src/modules/work-structure/__tests__/work-structure.routes.test.ts --maxWorkers=1` | Passed (52/52 tests) | observed |
| API service tests | `pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts src/modules/work-structure/__tests__/work-structure.service.test.ts --maxWorkers=1` | Passed (71/71 tests) | observed |
| API goal-details schema tests | `pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts src/modules/work-structure/__tests__/goal-details.schemas.test.ts --maxWorkers=1` | Passed (6/6 tests) | observed |
| GoalList tests | `pnpm exec vitest run --config vitest.config.ts src/features/projects/goal-list.test.tsx --maxWorkers=1` | Passed (9/9 tests) | observed |
| GoalListData tests | `pnpm exec vitest run --config vitest.config.ts src/features/projects/components/goal-list-data.test.tsx --maxWorkers=1` | Passed (5/5 tests) | observed |
| GoalDetail tests | `pnpm exec vitest run --config vitest.config.ts src/app/(app)/goals/[goalId]/_components/goal-detail.test.tsx --maxWorkers=1` | Passed (7/7 tests) | observed |
| GoalLayoutForm tests | `pnpm exec vitest run --config vitest.config.ts src/features/projects/components/goal-layout-form.test.tsx --maxWorkers=1` | Passed (7/7 tests) | observed |
| Issue timeline tests | `pnpm exec vitest run --config vitest.config.ts src/features/projects/components/issue-timeline.test.tsx --maxWorkers=1` | Passed (2/2 tests) | observed |
| Activity agent logo tests | `pnpm exec vitest run --config vitest.config.ts src/features/projects/components/activity-agent-logo.test.tsx --maxWorkers=1` | Passed (5/5 tests) | observed |
| Issue comments tests | `pnpm exec vitest run --config vitest.config.ts src/features/projects/components/issue-comments.test.tsx --maxWorkers=1` | Passed (37/37 tests) | observed |
| Issue comments data tests | `pnpm exec vitest run --config vitest.config.ts src/features/projects/components/issue-comments-data.test.tsx --maxWorkers=1` | Passed (3/3 tests) | observed |
| Issue comments loader tests | `pnpm exec vitest run --config vitest.config.ts src/features/projects/components/issue-comments-loader.test.tsx --maxWorkers=1` | Passed (4/4 tests) | observed |
| Global ActivityFeed tests | `pnpm exec vitest run --config vitest.config.ts src/features/collaboration/activity-feed.test.tsx --maxWorkers=1` | Passed (8/8 tests) | observed |
| Issue presentation tests | `pnpm exec vitest run --config vitest.config.ts src/app/(app)/issues/[issueRef]/_components/issue-presentation.test.tsx --maxWorkers=1` | Passed (13/13 tests) | observed |
| Issue detail data tests | `pnpm exec vitest run --config vitest.config.ts src/app/(app)/issues/[issueRef]/_components/issue-detail-data.test.tsx --maxWorkers=1` | Passed (5/5 tests) | observed |
| Hosted navigation tests | `pnpm exec vitest run --config vitest.config.ts src/components/shell/hosted-navigation.test.ts --maxWorkers=1` | Passed (3/3 tests) | observed |
| Nav config tests | `pnpm exec vitest run --config vitest.config.ts src/components/shell/nav-config.test.ts --maxWorkers=1` | Passed (16/16 tests) | observed |
| Project tabs tests | `pnpm exec vitest run --config vitest.config.ts src/app/(app)/projects/[projectId]/_components/project-tabs.test.ts --maxWorkers=1` | Passed (6/6 tests) | observed |
| API ESLint (changed files only) | `pnpm --filter @876/projects-api exec eslint --config eslint.config.mjs src/modules/work-structure/{goal-details.service.ts,work-structure.service.ts,__tests__/work-structure.routes.test.ts,__tests__/work-structure.service.test.ts}` | Passed (0 errors, 0 warnings) | observed |
| Web ESLint (changed files only) | `pnpm exec eslint <30 changed web files>` | 0 new errors/warnings; 4 pre-existing `no-restricted-imports` errors in `goal-detail.tsx` & `goal-list.tsx` (`@/components/ui/components/*`) and 1 pre-existing unused `now` warning in `project-overview.tsx` | observed |
| Prettier (newly added files) | `pnpm exec prettier --write <6 new files>` | Passed (all 6 new files formatted cleanly) | observed |
| AI attribution check | `pnpm check:attribution` | Passed (exit 0) | observed |
| Extension slots check | `pnpm verify:extension-slots` | Passed ("All extension slots verified.", exit 0) | observed |
| API workspace architecture check | `pnpm check:architecture` | Failed on pre-existing missing `deploy/netlify/api/functions/api.mts` (`ENOENT`, unrelated to our changes) | observed |
| API & Web TypeScript check | `node scripts/heavy.mjs check projects:typecheck-api -- pnpm --filter @876/projects-api typecheck` and `projects:typecheck-web -- pnpm exec tsc --noEmit` | API exited 134 (V8 JS heap OOM on ~2.5 GB available RAM); web remained queued (`2539 MB available, 2560 MB required`) and was cancelled to avoid starving the host | could not run here |
| `docs.check` workflow | `projects_workflow` `docs.check` with 34 changed paths, `project: "PROJ"` | Refused: `project is outside the authorized scope` for delegated credential | could not run here |
| Next.js production build & live Cloud UI check | `pnpm build` / browser verification | Skipped per Brief constraints (no heavy build / no live Cloud runtime here) | not run |

## Decisions taken and deviations

- **Delegated issue read fallback:** `projects_read` returned `not found` / unauthorized for `PROJ-97`, `PROJ-124`, `PROJ-125`, and `PROJ-126`. Followed the Brief instruction ("if refused, work from the title and code") and inspected git history and `/root/projects/876/packages/projects-hosted/src/extensions/entry.ts` (read-only) to confirm root causes.
- **Scoped placement of `mergeShellNavigation`:** Placed `mergeShellNavigation` in `src/components/shell/hosted-navigation.ts` instead of modifying `mergeNavigation` in `src/app-host/extension-registry.ts` to remain strictly within this Brief's allowed edit paths.
- **Prettier formatting scope:** Formatted all 6 newly created files with Prettier; avoided running `prettier --write` over pre-existing files with pre-existing style drift so diffs remain minimal and surgical.

## Not done

- **Orchestrator follow-ups:**
  1. **PROJ-124:** Verify `PROJ-124`'s description and close it as a duplicate of `PROJ-125` if confirmed.
  2. **Typecheck & `docs.check`:** Run full `pnpm typecheck` on a host with >2.5 GB available RAM and run `docs.check` with orchestrator credentials (the fixes are bug fixes to existing Goal summaries, activity attribution, and hosted nav deduplication; no public contracts changed).
  3. **Live Cloud verification for PROJ-126:** Verify in a running Cloud shell that the sidebar, mobile navigation, search menu, and project tab bar show only one `Time` / `Time Tracking` entry and no duplicate `Finance` tab.
- **Out-of-scope observations (proposals only, not edited):**
  1. **PROJ-97 portal & plan-work follow-up:** `apps/api/src/modules/portal/portal.serializers.ts` (`PortalGoal`) does not currently expose `summary`, and `src/features/collaboration/components/plan-work-form.tsx` + `apps/api/src/modules/plans/plans.service.ts` (`create-goal` action) do not include a `summary` field (touching those requires `sdk/`, `portal`, and `plans` contract changes outside this Brief's scope).
  2. **PROJ-126 optional refactor:** Once merged, `mergeNavigation` in `src/app-host/extension-registry.ts` can optionally accept `hostedPages` directly so `src/components/shell/hosted-navigation.ts` is not needed as a wrapper.
  3. **Pre-existing ESLint issues in touched legacy Goal components:** `src/features/projects/goal-detail.tsx` and `src/features/projects/goal-list.tsx` still import from `@/components/ui/components/*` (flagged by `no-restricted-imports`). Migrating those legacy primitives to `src/design-system` was left untouched to keep the PR focused on PROJ-97.
