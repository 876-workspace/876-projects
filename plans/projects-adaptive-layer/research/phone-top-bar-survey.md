# Phone top bar survey of Projects screens

Issue PROJ-980 · Plan: Adaptive layer in 876 Projects, Phase 3 (D08) · Written with the code in `src/design-system/adaptive/shell/projects-top-bars.ts`.

Scope: every `page.tsx` under `src/app/(app)/`, with route groups such as `(list)` folded into their URL. 214 routes.

## How to read this

- **Configuration** is one of Console's top bar configurations (`top-bar-config.ts`): `root-list`, `root-page`, `pushed-list`, `pushed-page`, `record`, `form`, `none`. `resolveProjectsTopBar(pathname)` returns it, and a page can refine it with `<PageChrome>`. The table below is that function's output for each route, so the survey and the code cannot drift.
- **Back** is where the round back button goes: the nearest ancestor route that renders UI, or an override (`/install` and `/workspaces/new` go to Home; a team's cycles go to Cycles). Root screens have none.
- **Actions** are what the actions capsule shows. Pages publish their own through `PageHeader` (Phases 4 to 6). Until a page does, root and pushed lists show the shell's create actions (New issue as the primary, New project in the `⋯` menu) when global add is on; this replaces the floating global add. Records get quick actions in Phase 5. Forms keep Save and Cancel in the form.
- **Status slot**: the usage ring (PROJ-869) sits in the status slot on configurations that show status (`root-list`, `root-page`, `pushed-list`), for viewers who can see the fleet and have the ring turned on. A page's own status (a record's progress ring) wins.
- **Uses today** lists the components on the route's page, layout and `_components` that later phases replace: `ResourceToolbar`, `FloatingActions`, `DataTable`, `DropdownMenu`, `AlertDialog`, `ListDetailShell`, `DetailCard`, `useIsMobile`. It is a text search of those files, so a component used through a shared feature component is not listed.

## Counts

| Configuration | Routes |
| --- | --- |
| root-list | 25 |
| pushed-list | 45 |
| pushed-page | 18 |
| record | 82 |
| form | 44 |
| root-page | 0 under `(app)`; the gallery `/dev/adaptive` is one |

## Findings

1. Every route under a record is a tab of it and takes the `record` configuration, as in Console: `/projects/[projectId]/issues`, `/plans`, `/docs` and the rest share the project's back to `/projects`.
2. Custom modules (`/m/[moduleKey]`) are root lists; their records go back to the module list.
3. Settings pages go back to `/settings`, and `/settings` goes back to Home. Settings detail screens (`/settings/webhooks/[endpointId]`) go back to their section.
4. Nothing under `(app)` only redirects today, so no route uses `none`.
5. The usage ring used to float on its own at the top right of phones, apart from the create button. In the status slot it sits in the actions capsule beside the create action (PROJ-869).

## Routes

| Route | Configuration | Back | Actions | Status slot | Uses today |
| --- | --- | --- | --- | --- | --- |
| `/` | root-list | none | page actions; shell create (New issue, New project) when the page declares none | usage ring | none |
| `/activity` | root-list | none | page actions; shell create (New issue, New project) when the page declares none | usage ring | ResourceToolbar |
| `/agents` | root-list | none | page actions; shell create (New issue, New project) when the page declares none | usage ring | none |
| `/board` | root-list | none | page actions; shell create (New issue, New project) when the page declares none | usage ring | none |
| `/calendar` | root-list | none | page actions; shell create (New issue, New project) when the page declares none | usage ring | ResourceToolbar |
| `/calendar/events/[eventId]` | record | `/calendar` | record quick actions (Phase 5) | none | none |
| `/calendar/events/[eventId]/edit` | form | `/calendar/events/…` | none: Save and Cancel stay in the form | none | none |
| `/calendar/events/new` | form | `/calendar` | none: Save and Cancel stay in the form | none | none |
| `/cycles` | root-list | none | page actions; shell create (New issue, New project) when the page declares none | usage ring | ResourceToolbar |
| `/cycles/[cycleId]` | record | `/cycles` | record quick actions (Phase 5) | none | none |
| `/cycles/[cycleId]/edit` | form | `/cycles/…` | none: Save and Cancel stay in the form | none | none |
| `/cycles/new` | form | `/cycles` | none: Save and Cancel stay in the form | none | none |
| `/dashboards` | root-list | none | page actions; shell create (New issue, New project) when the page declares none | usage ring | ResourceToolbar |
| `/dashboards/[dashboardId]` | record | `/dashboards` | record quick actions (Phase 5) | none | ResourceToolbar |
| `/design` | pushed-page | `/` | none | none | AlertDialog, DetailCard, DropdownMenu, ResourceToolbar |
| `/docs` | root-list | none | page actions; shell create (New issue, New project) when the page declares none | usage ring | ResourceToolbar |
| `/fleet` | root-list | none | page actions; shell create (New issue, New project) when the page declares none | usage ring | none |
| `/fleet/queue` | pushed-list | `/fleet` | page actions; shell create when the page declares none | usage ring | none |
| `/fleet/usage` | pushed-list | `/fleet` | page actions; shell create when the page declares none | usage ring | none |
| `/forms/custom/[moduleId]` | pushed-list | `/` | page actions; shell create when the page declares none | usage ring | none |
| `/glossary` | root-list | none | page actions; shell create (New issue, New project) when the page declares none | usage ring | none |
| `/goals` | root-list | none | page actions; shell create (New issue, New project) when the page declares none | usage ring | ResourceToolbar |
| `/goals/[goalId]` | record | `/goals` | record quick actions (Phase 5) | none | none |
| `/goals/[goalId]/clone` | form | `/goals/…` | none: Save and Cancel stay in the form | none | none |
| `/goals/[goalId]/edit` | form | `/goals/…` | none: Save and Cancel stay in the form | none | none |
| `/goals/[goalId]/promote` | form | `/goals/…` | none: Save and Cancel stay in the form | none | none |
| `/goals/new` | form | `/goals` | none: Save and Cancel stay in the form | none | none |
| `/inbox` | root-list | none | page actions; shell create (New issue, New project) when the page declares none | usage ring | ResourceToolbar |
| `/initiatives` | root-list | none | page actions; shell create (New issue, New project) when the page declares none | usage ring | ResourceToolbar |
| `/initiatives/[initiativeId]` | record | `/initiatives` | record quick actions (Phase 5) | none | none |
| `/initiatives/[initiativeId]/edit` | form | `/initiatives/…` | none: Save and Cancel stay in the form | none | none |
| `/initiatives/new` | form | `/initiatives` | none: Save and Cancel stay in the form | none | none |
| `/install` | pushed-page | `/` | none | none | none |
| `/intake/[formId]` | pushed-list | `/` | page actions; shell create when the page declares none | usage ring | none |
| `/issues` | root-list | none | page actions; shell create (New issue, New project) when the page declares none | usage ring | none |
| `/issues/[issueRef]` | record | `/issues` | record quick actions (Phase 5) | none | none |
| `/issues/[issueRef]/activity` | record | `/issues/…` | record quick actions (Phase 5) | none | none |
| `/issues/[issueRef]/discussion` | record | `/issues/…` | record quick actions (Phase 5) | none | none |
| `/issues/[issueRef]/edit` | form | `/issues/…` | none: Save and Cancel stay in the form | none | none |
| `/issues/[issueRef]/files` | record | `/issues/…` | record quick actions (Phase 5) | none | none |
| `/issues/[issueRef]/runs` | record | `/issues/…` | record quick actions (Phase 5) | none | none |
| `/issues/drafts` | pushed-list | `/issues` | page actions; shell create when the page declares none | usage ring | none |
| `/issues/new` | form | `/issues` | none: Save and Cancel stay in the form | none | none |
| `/labels` | root-list | none | page actions; shell create (New issue, New project) when the page declares none | usage ring | ResourceToolbar |
| `/labels/[labelId]` | record | `/labels` | record quick actions (Phase 5) | none | none |
| `/labels/[labelId]/edit` | form | `/labels/…` | none: Save and Cancel stay in the form | none | none |
| `/labels/new` | form | `/labels` | none: Save and Cancel stay in the form | none | none |
| `/m/[moduleKey]` | root-list | none | page actions; shell create (New issue, New project) when the page declares none | usage ring | ResourceToolbar |
| `/m/[moduleKey]/[recordId]` | record | `/m/…` | record quick actions (Phase 5) | none | none |
| `/m/[moduleKey]/[recordId]/edit` | form | `/m/…/…` | none: Save and Cancel stay in the form | none | none |
| `/m/[moduleKey]/new` | form | `/m/…` | none: Save and Cancel stay in the form | none | none |
| `/m/[moduleKey]/reports` | pushed-list | `/m/…` | page actions; shell create when the page declares none | usage ring | ResourceToolbar |
| `/my-work` | root-list | none | page actions; shell create (New issue, New project) when the page declares none | usage ring | ResourceToolbar |
| `/notifications` | root-list | none | page actions; shell create (New issue, New project) when the page declares none | usage ring | ResourceToolbar |
| `/project-updates` | root-list | none | page actions; shell create (New issue, New project) when the page declares none | usage ring | none |
| `/project-updates/[updateId]` | record | `/project-updates` | record quick actions (Phase 5) | none | none |
| `/projects` | root-list | none | page actions; shell create (New issue, New project) when the page declares none | usage ring | ResourceToolbar |
| `/projects/[projectId]` | record | `/projects` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/activity` | record | `/projects/…` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/change-tours/[issueRef]` | record | `/projects/…` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/clients` | record | `/projects/…` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/clone` | form | `/projects/…` | none: Save and Cancel stay in the form | none | none |
| `/projects/[projectId]/code` | record | `/projects/…` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/context` | record | `/projects/…` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/decisions` | record | `/projects/…` | record quick actions (Phase 5) | none | ResourceToolbar |
| `/projects/[projectId]/decisions/[decisionId]` | record | `/projects/…/decisions` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/discussions` | record | `/projects/…` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/discussions/[discussionId]` | record | `/projects/…/discussions` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/docs` | record | `/projects/…` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/docs/[...key]` | record | `/projects/…/docs` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/docs/changes` | record | `/projects/…/docs` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/docs/maintain` | record | `/projects/…/docs` | record quick actions (Phase 5) | none | ResourceToolbar |
| `/projects/[projectId]/docs/maintain/entities/[entityRef]` | record | `/projects/…/docs/maintain` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/docs/maintain/pages/[...key]` | record | `/projects/…/docs/maintain` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/docs/new` | form | `/projects/…/docs` | none: Save and Cancel stay in the form | none | none |
| `/projects/[projectId]/docs/products/[productKey]` | record | `/projects/…/docs` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/docs/products/[productKey]/[setKey]` | record | `/projects/…/docs/products/…` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/docs/revisions/[...key]` | record | `/projects/…/docs` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/docs/sets/[setKey]` | record | `/projects/…/docs` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/docs/undecided` | record | `/projects/…/docs` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/finance` | record | `/projects/…` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/finance/billing/edit` | form | `/projects/…/finance` | none: Save and Cancel stay in the form | none | none |
| `/projects/[projectId]/finance/budgets/[budgetId]/edit` | form | `/projects/…/finance` | none: Save and Cancel stay in the form | none | none |
| `/projects/[projectId]/finance/budgets/new` | form | `/projects/…/finance` | none: Save and Cancel stay in the form | none | none |
| `/projects/[projectId]/finance/rates/[rateId]/edit` | form | `/projects/…/finance` | none: Save and Cancel stay in the form | none | none |
| `/projects/[projectId]/finance/rates/new` | form | `/projects/…/finance` | none: Save and Cancel stay in the form | none | none |
| `/projects/[projectId]/gantt` | record | `/projects/…` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/glossary` | record | `/projects/…` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/issues` | record | `/projects/…` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/m/[moduleKey]` | record | `/projects/…` | record quick actions (Phase 5) | none | ResourceToolbar |
| `/projects/[projectId]/plans` | record | `/projects/…` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/plans/[planId]` | record | `/projects/…/plans` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/plans/[planId]/edit` | form | `/projects/…/plans/…` | none: Save and Cancel stay in the form | none | none |
| `/projects/[projectId]/plans/[planId]/phases` | record | `/projects/…/plans/…` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/plans/[planId]/work` | record | `/projects/…/plans/…` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/plans/new` | form | `/projects/…/plans` | none: Save and Cancel stay in the form | none | none |
| `/projects/[projectId]/posts` | record | `/projects/…` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/posts/[postId]` | record | `/projects/…/posts` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/releases` | record | `/projects/…` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/releases/[releaseId]` | record | `/projects/…/releases` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/releases/[releaseId]/edit` | form | `/projects/…/releases/…` | none: Save and Cancel stay in the form | none | none |
| `/projects/[projectId]/releases/units/[unitId]` | record | `/projects/…/releases` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/review` | record | `/projects/…` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/runs` | record | `/projects/…` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/save-as-template` | form | `/projects/…` | none: Save and Cancel stay in the form | none | none |
| `/projects/[projectId]/settings` | record | `/projects/…` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/software` | record | `/projects/…` | record quick actions (Phase 5) | none | ResourceToolbar |
| `/projects/[projectId]/software/[entityRef]` | record | `/projects/…/software` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/time` | record | `/projects/…` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/updates` | record | `/projects/…` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/verification` | record | `/projects/…` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/x/[module]/[[...path]]` | record | `/projects/…/x/…` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/x/client-portal` | record | `/projects/…` | record quick actions (Phase 5) | none | none |
| `/projects/[projectId]/x/customers` | record | `/projects/…` | record quick actions (Phase 5) | none | none |
| `/projects/new` | form | `/projects` | none: Save and Cancel stay in the form | none | none |
| `/projects/new/from-template` | form | `/projects/new` | none: Save and Cancel stay in the form | none | none |
| `/reports` | root-list | none | page actions; shell create (New issue, New project) when the page declares none | usage ring | ResourceToolbar |
| `/reports/[key]` | pushed-list | `/reports` | page actions; shell create when the page declares none | usage ring | none |
| `/reports/ai-delivery` | pushed-list | `/reports` | page actions; shell create when the page declares none | usage ring | ResourceToolbar |
| `/reports/deployed` | pushed-list | `/reports` | page actions; shell create when the page declares none | usage ring | ResourceToolbar |
| `/reports/runs` | pushed-list | `/reports` | page actions; shell create when the page declares none | usage ring | ResourceToolbar |
| `/reports/runs/[reportId]` | record | `/reports/runs` | record quick actions (Phase 5) | none | none |
| `/review` | root-list | none | page actions; shell create (New issue, New project) when the page declares none | usage ring | none |
| `/runs` | root-list | none | page actions; shell create (New issue, New project) when the page declares none | usage ring | none |
| `/runs/[runId]` | record | `/runs` | record quick actions (Phase 5) | none | none |
| `/runs/ai-catalog` | pushed-list | `/runs` | page actions; shell create when the page declares none | usage ring | none |
| `/runs/ai-catalog/admin` | pushed-list | `/runs/ai-catalog` | page actions; shell create when the page declares none | usage ring | none |
| `/runs/ai-catalog/developers/[key]` | record | `/runs/ai-catalog` | record quick actions (Phase 5) | none | none |
| `/runs/ai-catalog/families/[key]` | record | `/runs/ai-catalog` | record quick actions (Phase 5) | none | none |
| `/runs/ai-catalog/harnesses` | pushed-list | `/runs/ai-catalog` | page actions; shell create when the page declares none | usage ring | none |
| `/runs/ai-catalog/harnesses/[key]` | record | `/runs/ai-catalog/harnesses` | record quick actions (Phase 5) | none | none |
| `/runs/ai-catalog/models/[key]` | record | `/runs/ai-catalog` | record quick actions (Phase 5) | none | none |
| `/runs/ai-catalog/plans` | pushed-list | `/runs/ai-catalog` | page actions; shell create when the page declares none | usage ring | none |
| `/runs/ai-catalog/providers` | pushed-list | `/runs/ai-catalog` | page actions; shell create when the page declares none | usage ring | none |
| `/runs/ai-catalog/providers/[key]` | record | `/runs/ai-catalog/providers` | record quick actions (Phase 5) | none | none |
| `/runs/ai-catalog/review` | pushed-list | `/runs/ai-catalog` | page actions; shell create when the page declares none | usage ring | none |
| `/runs/ai-catalog/routes/[key]` | record | `/runs/ai-catalog` | record quick actions (Phase 5) | none | none |
| `/runs/briefs/[briefId]` | record | `/runs` | record quick actions (Phase 5) | none | none |
| `/runs/corrections/[taskId]` | record | `/runs` | record quick actions (Phase 5) | none | none |
| `/runs/executions/[executionId]` | record | `/runs` | record quick actions (Phase 5) | none | none |
| `/settings` | pushed-page | `/` | none | none | none |
| `/settings/agents` | pushed-list | `/settings` | page actions; shell create when the page declares none | usage ring | none |
| `/settings/announcements` | pushed-list | `/settings` | page actions; shell create when the page declares none | usage ring | AlertDialog |
| `/settings/appearance` | pushed-page | `/settings` | none | none | none |
| `/settings/automation` | pushed-list | `/settings` | page actions; shell create when the page declares none | usage ring | ResourceToolbar |
| `/settings/automation/[ruleId]` | record | `/settings/automation` | record quick actions (Phase 5) | none | none |
| `/settings/automation/new` | form | `/settings/automation` | none: Save and Cancel stay in the form | none | none |
| `/settings/calendar` | pushed-page | `/settings` | none | none | none |
| `/settings/capacity` | pushed-list | `/settings` | page actions; shell create when the page declares none | usage ring | ResourceToolbar |
| `/settings/capacity/[capacityId]/edit` | form | `/settings/capacity` | none: Save and Cancel stay in the form | none | none |
| `/settings/capacity/new` | form | `/settings/capacity` | none: Save and Cancel stay in the form | none | none |
| `/settings/custom-fields` | pushed-list | `/settings` | page actions; shell create when the page declares none | usage ring | none |
| `/settings/custom-modules` | pushed-list | `/settings` | page actions; shell create when the page declares none | usage ring | ResourceToolbar |
| `/settings/custom-modules/[moduleId]` | record | `/settings/custom-modules` | record quick actions (Phase 5) | none | none |
| `/settings/custom-modules/[moduleId]/intake-form` | form | `/settings/custom-modules/…` | none: Save and Cancel stay in the form | none | none |
| `/settings/custom-modules/new` | form | `/settings/custom-modules` | none: Save and Cancel stay in the form | none | none |
| `/settings/dashboard` | pushed-page | `/settings` | none | none | none |
| `/settings/delivery` | pushed-page | `/settings` | none | none | none |
| `/settings/dependency-order` | pushed-page | `/settings` | none | none | none |
| `/settings/docs-teamspaces` | pushed-list | `/settings` | page actions; shell create when the page declares none | usage ring | ResourceToolbar |
| `/settings/docs-teamspaces/[teamspaceId]` | record | `/settings/docs-teamspaces` | record quick actions (Phase 5) | none | none |
| `/settings/exports` | pushed-page | `/settings` | none | none | none |
| `/settings/github` | pushed-list | `/settings` | page actions; shell create when the page declares none | usage ring | none |
| `/settings/goal-fields` | pushed-list | `/settings` | page actions; shell create when the page declares none | usage ring | none |
| `/settings/goals` | pushed-page | `/settings` | none | none | none |
| `/settings/health` | pushed-page | `/settings` | none | none | none |
| `/settings/imports` | pushed-list | `/settings` | page actions; shell create when the page declares none | usage ring | ResourceToolbar |
| `/settings/imports/[jobId]` | record | `/settings/imports` | record quick actions (Phase 5) | none | none |
| `/settings/integrations` | pushed-list | `/settings` | page actions; shell create when the page declares none | usage ring | ResourceToolbar |
| `/settings/integrations/github` | pushed-list | `/settings/integrations` | page actions; shell create when the page declares none | usage ring | none |
| `/settings/integrations/new` | form | `/settings/integrations` | none: Save and Cancel stay in the form | none | none |
| `/settings/interaction` | pushed-page | `/settings` | none | none | none |
| `/settings/issue-intake` | pushed-page | `/settings` | none | none | AlertDialog |
| `/settings/labels` | pushed-list | `/settings` | page actions; shell create when the page declares none | usage ring | ResourceToolbar |
| `/settings/labels/new` | form | `/settings/labels` | none: Save and Cancel stay in the form | none | none |
| `/settings/layouts` | pushed-list | `/settings` | page actions; shell create when the page declares none | usage ring | ResourceToolbar |
| `/settings/layouts/[layoutId]/edit` | form | `/settings/layouts` | none: Save and Cancel stay in the form | none | none |
| `/settings/layouts/new` | form | `/settings/layouts` | none: Save and Cancel stay in the form | none | none |
| `/settings/modules` | pushed-list | `/settings` | page actions; shell create when the page declares none | usage ring | none |
| `/settings/notifications` | pushed-page | `/settings` | none | none | none |
| `/settings/personal-agents` | pushed-list | `/settings` | page actions; shell create when the page declares none | usage ring | none |
| `/settings/project-fields` | pushed-list | `/settings` | page actions; shell create when the page declares none | usage ring | none |
| `/settings/public-sharing` | pushed-page | `/settings` | none | none | none |
| `/settings/shared-rules` | pushed-list | `/settings` | page actions; shell create when the page declares none | usage ring | ResourceToolbar |
| `/settings/start-page` | pushed-page | `/settings` | none | none | none |
| `/settings/teams` | pushed-list | `/settings` | page actions; shell create when the page declares none | usage ring | AlertDialog, ResourceToolbar |
| `/settings/teams/[teamId]` | record | `/settings/teams` | record quick actions (Phase 5) | none | none |
| `/settings/templates` | pushed-list | `/settings` | page actions; shell create when the page declares none | usage ring | ResourceToolbar |
| `/settings/templates/[templateId]` | record | `/settings/templates` | record quick actions (Phase 5) | none | none |
| `/settings/templates/[templateId]/edit` | form | `/settings/templates/…` | none: Save and Cancel stay in the form | none | none |
| `/settings/theme` | pushed-page | `/settings` | none | none | none |
| `/settings/users` | pushed-list | `/settings` | page actions; shell create when the page declares none | usage ring | none |
| `/settings/users/[membershipId]` | record | `/settings/users` | record quick actions (Phase 5) | none | none |
| `/settings/users/[membershipId]/access` | record | `/settings/users/…` | record quick actions (Phase 5) | none | none |
| `/settings/users/[membershipId]/permissions` | record | `/settings/users/…` | record quick actions (Phase 5) | none | none |
| `/settings/webhooks` | pushed-list | `/settings` | page actions; shell create when the page declares none | usage ring | ResourceToolbar |
| `/settings/webhooks/[endpointId]` | record | `/settings/webhooks` | record quick actions (Phase 5) | none | none |
| `/settings/webhooks/[endpointId]/edit` | form | `/settings/webhooks/…` | none: Save and Cancel stay in the form | none | none |
| `/settings/webhooks/new` | form | `/settings/webhooks` | none: Save and Cancel stay in the form | none | none |
| `/settings/work-item-types` | pushed-list | `/settings` | page actions; shell create when the page declares none | usage ring | ResourceToolbar |
| `/settings/workflow-states` | pushed-list | `/settings` | page actions; shell create when the page declares none | usage ring | ResourceToolbar |
| `/settings/workflows` | pushed-list | `/settings` | page actions; shell create when the page declares none | usage ring | ResourceToolbar |
| `/settings/workflows/[workItemTypeId]` | record | `/settings/workflows` | record quick actions (Phase 5) | none | none |
| `/settings/workspace-identity` | pushed-page | `/settings` | none | none | none |
| `/task-lists/[taskListId]/edit` | form | `/task-lists/…` | none: Save and Cancel stay in the form | none | none |
| `/task-lists/new` | form | `/` | none: Save and Cancel stay in the form | none | none |
| `/teams/[teamId]/cycles` | record | `/cycles` | record quick actions (Phase 5) | none | ResourceToolbar |
| `/time` | root-list | none | page actions; shell create (New issue, New project) when the page declares none | usage ring | ResourceToolbar |
| `/time/approvals` | pushed-list | `/time` | page actions; shell create when the page declares none | usage ring | ResourceToolbar |
| `/triage` | root-list | none | page actions; shell create (New issue, New project) when the page declares none | usage ring | ResourceToolbar |
| `/workspaces/new` | form | `/` | none: Save and Cancel stay in the form | none | none |
| `/x/[module]/[[...path]]` | pushed-list | `/x/…` | page actions; shell create when the page declares none | usage ring | none |
| `/x/customers/[[...path]]` | pushed-list | `/x/customers` | page actions; shell create when the page declares none | usage ring | none |
| `/x/delivery-library/[[...path]]` | pushed-list | `/x/delivery-library` | page actions; shell create when the page declares none | usage ring | none |
