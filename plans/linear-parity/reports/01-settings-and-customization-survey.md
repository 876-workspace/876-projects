# Linear and Notion settings and customization survey

## Summary

Projects already has a broad set of settings routes and 17 catalog modules, including work tracking, goals, cycles, reports, automation, integrations, documentation, customers, and custom data. The routes for custom modules, fields, layouts, workflow states, templates, teams, notifications, integrations, and webhooks are implemented. The catalog currently marks every entitled module enabled by default and gives every module an empty `preferences` array (`sdk/src/settings-catalog.ts`, `sdk/src/product/modules.ts`).

The main gaps against the surveyed Linear and Notion surfaces are: configurable workspace and team administration; flexible saved views and view-level customization; a general-purpose database/content model and its property, layout, and relation capabilities; fine-grained personal appearance and notification preferences; mature team and issue intake capabilities; and workspace security, member governance, and integration breadth. Some areas exist in Projects but are narrower or not represented in the module catalog. “Gap” below means no matching capability was found in the inspected Projects routes, module definitions, app screens, or API module names; it does not assert that no uninspected backend capability exists.

## Projects inventory

### Settings pages

Status is based on the route implementation, not a claim that the feature is complete. “Built” means the route has an implemented page and connected feature surface; “partial” means the page exists but its route or settings coverage is limited. Every setting route was inspected, including nested create/edit/detail routes.

| Settings page | Status | Evidence |
| --- | --- | --- |
| Settings home | Partial | `src/app/(app)/settings/page.tsx`; navigation/index surface only, no broad searchable settings directory found |
| Agents | Built | `src/app/(app)/settings/agents/page.tsx` |
| Automation rules | Built | `src/app/(app)/settings/automation/page.tsx`, `new/page.tsx`, `[ruleId]/page.tsx` |
| Capacity | Built | `src/app/(app)/settings/capacity/page.tsx`, `new/page.tsx`, `[capacityId]/edit/page.tsx` |
| Custom fields | Built | `src/app/(app)/settings/custom-fields/page.tsx` |
| Custom modules | Built | `src/app/(app)/settings/custom-modules/page.tsx`, `new/page.tsx`, `[moduleId]/page.tsx` |
| Dashboard | Built | `src/app/(app)/settings/dashboard/page.tsx` |
| Delivery | Built | `src/app/(app)/settings/delivery/page.tsx` |
| Docs teamspaces | Built | `src/app/(app)/settings/docs-teamspaces/page.tsx`, `[teamspaceId]/page.tsx` |
| GitHub | Built | `src/app/(app)/settings/github/page.tsx` |
| Goal fields | Built | `src/app/(app)/settings/goal-fields/page.tsx` |
| Goals | Partial | `src/app/(app)/settings/goals/page.tsx` is a short route and does not expose a comparably broad goal-configuration surface |
| Health | Built | `src/app/(app)/settings/health/page.tsx` |
| Imports | Built | `src/app/(app)/settings/imports/page.tsx`, `[jobId]/page.tsx` |
| Integrations | Built | `src/app/(app)/settings/integrations/page.tsx`, `new/page.tsx`, `github/page.tsx` |
| Layouts | Built | `src/app/(app)/settings/layouts/page.tsx`, `new/page.tsx`, `[layoutId]/edit/page.tsx` |
| Modules | Built | `src/app/(app)/settings/modules/page.tsx` |
| Notifications | Built | `src/app/(app)/settings/notifications/page.tsx` |
| Personal agents | Built | `src/app/(app)/settings/personal-agents/page.tsx` |
| Project fields | Built | `src/app/(app)/settings/project-fields/page.tsx` |
| Shared rules | Built | `src/app/(app)/settings/shared-rules/page.tsx` |
| Teams | Built | `src/app/(app)/settings/teams/page.tsx`, `[teamId]/page.tsx` |
| Templates | Built | `src/app/(app)/settings/templates/page.tsx`, `[templateId]/page.tsx`, `[templateId]/edit/page.tsx` |
| Users | Built | `src/app/(app)/settings/users/(list)/page.tsx`, `[membershipId]/page.tsx`, `access/page.tsx`, `permissions/page.tsx` |
| Webhooks | Built | `src/app/(app)/settings/webhooks/page.tsx`, `new/page.tsx`, `[endpointId]/page.tsx`, `[endpointId]/edit/page.tsx` |
| Work item types | Built | `src/app/(app)/settings/work-item-types/page.tsx` |
| Workflow states | Built | `src/app/(app)/settings/workflow-states/page.tsx` |
| Workflows | Built | `src/app/(app)/settings/workflows/page.tsx`, `[workItemTypeId]/page.tsx` |

No explicit “coming soon” or placeholder copy was found in the inspected pages. This does not establish feature completeness; the two partial entries are based on their route shape and coverage.

Exact page files inspected (50):

- `src/app/(app)/settings/agents/page.tsx`
- `src/app/(app)/settings/automation/[ruleId]/page.tsx`
- `src/app/(app)/settings/automation/new/page.tsx`
- `src/app/(app)/settings/automation/page.tsx`
- `src/app/(app)/settings/capacity/[capacityId]/edit/page.tsx`
- `src/app/(app)/settings/capacity/new/page.tsx`
- `src/app/(app)/settings/capacity/page.tsx`
- `src/app/(app)/settings/custom-fields/page.tsx`
- `src/app/(app)/settings/custom-modules/[moduleId]/page.tsx`
- `src/app/(app)/settings/custom-modules/new/page.tsx`
- `src/app/(app)/settings/custom-modules/page.tsx`
- `src/app/(app)/settings/dashboard/page.tsx`
- `src/app/(app)/settings/delivery/page.tsx`
- `src/app/(app)/settings/docs-teamspaces/[teamspaceId]/page.tsx`
- `src/app/(app)/settings/docs-teamspaces/page.tsx`
- `src/app/(app)/settings/github/page.tsx`
- `src/app/(app)/settings/goal-fields/page.tsx`
- `src/app/(app)/settings/goals/page.tsx`
- `src/app/(app)/settings/health/page.tsx`
- `src/app/(app)/settings/imports/[jobId]/page.tsx`
- `src/app/(app)/settings/imports/page.tsx`
- `src/app/(app)/settings/integrations/github/page.tsx`
- `src/app/(app)/settings/integrations/new/page.tsx`
- `src/app/(app)/settings/integrations/page.tsx`
- `src/app/(app)/settings/layouts/[layoutId]/edit/page.tsx`
- `src/app/(app)/settings/layouts/new/page.tsx`
- `src/app/(app)/settings/layouts/page.tsx`
- `src/app/(app)/settings/modules/page.tsx`
- `src/app/(app)/settings/notifications/page.tsx`
- `src/app/(app)/settings/page.tsx`
- `src/app/(app)/settings/personal-agents/page.tsx`
- `src/app/(app)/settings/project-fields/page.tsx`
- `src/app/(app)/settings/shared-rules/page.tsx`
- `src/app/(app)/settings/teams/[teamId]/page.tsx`
- `src/app/(app)/settings/teams/page.tsx`
- `src/app/(app)/settings/templates/[templateId]/edit/page.tsx`
- `src/app/(app)/settings/templates/[templateId]/page.tsx`
- `src/app/(app)/settings/templates/page.tsx`
- `src/app/(app)/settings/users/(list)/page.tsx`
- `src/app/(app)/settings/users/[membershipId]/access/page.tsx`
- `src/app/(app)/settings/users/[membershipId]/page.tsx`
- `src/app/(app)/settings/users/[membershipId]/permissions/page.tsx`
- `src/app/(app)/settings/webhooks/[endpointId]/edit/page.tsx`
- `src/app/(app)/settings/webhooks/[endpointId]/page.tsx`
- `src/app/(app)/settings/webhooks/new/page.tsx`
- `src/app/(app)/settings/webhooks/page.tsx`
- `src/app/(app)/settings/work-item-types/page.tsx`
- `src/app/(app)/settings/workflow-states/page.tsx`
- `src/app/(app)/settings/workflows/[workItemTypeId]/page.tsx`
- `src/app/(app)/settings/workflows/page.tsx`

### Catalog modules

All 17 modules below are present in `sdk/src/product/modules.ts`. `sdk/src/settings-catalog.ts` derives the catalog from this list, sets optionality for everything except Projects and Issues, defaults modules to enabled, and assigns no module-specific preferences.

| Module key | Catalog label | Evidence |
| --- | --- | --- |
| `projects` | Projects | `sdk/src/product/modules.ts`; Projects app/API surface under `src/app/(app)/projects` and `apps/api/src/modules/projects` |
| `issues` | Issues | `sdk/src/product/modules.ts`; issue screens and API modules |
| `teams` | Teams | Catalog; `apps/api/src/modules/teams` and settings Teams routes |
| `goals` | Goals | Catalog; goals app route and settings routes |
| `cycles` | Cycles | Catalog; `src/app/(app)/cycles/page.tsx` |
| `calendar` | Calendar | Catalog; `src/app/(app)/calendar/page.tsx` |
| `time-tracking` | Time Tracking | Catalog; `src/app/(app)/time/page.tsx` |
| `reports` | Reports | Catalog; `src/app/(app)/reports/page.tsx` |
| `delivery` | Delivery | Catalog; Delivery settings and Runs/Briefs surfaces |
| `automation` | Automation | Catalog; automation settings and API module |
| `integrations` | Integrations | Catalog; integration settings and API modules |
| `documentation` | Documentation | Catalog; Docs app and API surfaces |
| `project-finance` | Project Finance | Catalog; finance API module |
| `client-portal` | Client Portal | Catalog; module capability is cataloged |
| `customers` | Customers | Catalog; `apps/api/src/modules/customers` |
| `delivery-library` | Delivery Library | Catalog; module capability is cataloged |
| `custom-data` | Custom Data | Catalog; custom modules and custom fields API/settings |

### Top-level app screens

The following top-level routes have a `page.tsx` in `src/app/(app)/`: Activity, Agents, Board, Calendar, Cycles, Dashboards, Design, Docs, Fleet, Glossary, Goals, Inbox, Initiatives, Install, Labels, My Work, Notifications, Reports, Review, Runs, Settings, Time, and Triage. Their existence demonstrates a route/screen, not feature parity with a competitor. No broad user-configurable workspace canvas or general-purpose database system comparable to Notion’s database model was found in the inspected app routes and module catalog.

### Selected API module evidence

The API has dedicated module directories for `projects`, `linear-compat`, `finance`, and other domain capabilities. The inspection also found module directories for `teams`, `custom-fields`, `custom-modules`, `initiatives`, and `customers`. These establish implemented domain ownership in the API, but the settings-route inventory is the evidence for the corresponding admin UI. The presence of `linear-compat` is not evidence that all Linear feature behavior is implemented.

## Linear gaps

Linear sources reviewed: [workspaces](https://linear.app/docs/workspaces), [teams](https://linear.app/docs/teams), [custom views](https://linear.app/docs/custom-views), [cycles](https://linear.app/docs/use-cycles), [initiatives](https://linear.app/docs/initiatives), [automations](https://linear.app/docs/automations), [triage](https://linear.app/docs/triage), [issue templates](https://linear.app/docs/issue-templates), [project templates](https://linear.app/docs/project-templates), [notifications](https://linear.app/docs/notifications), [account preferences](https://linear.app/docs/account-preferences), [API and webhooks](https://linear.app/docs/api-and-webhooks), [customer requests](https://linear.app/docs/customer-requests), and [documents](https://linear.app/docs/documents).

| Item | Source URL | Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- |
| Workspace administration: workspace identity, domain key, announcements, multiple-workspace management and lifecycle controls | https://linear.app/docs/workspaces | Partial: Projects has workspace settings and user/team administration, but the surveyed settings surface does not show Linear’s workspace identity, announcement, or multi-workspace administration breadth | Workspace identity and announcements | Module |
| Team-level settings and hierarchy: team identifiers, time zones, membership/access policy, hierarchy, team-specific workflow configuration and copying settings | https://linear.app/docs/teams | Partial: Teams and user access pages exist; the inspected pages do not show the full set of team-owned settings and parent/subteam workflow controls | Team workflow and access settings | Feature inside Teams |
| Team-owned labels and project statuses, in addition to issue/work item states | https://linear.app/changelog/2024-03-19-custom-statuses-for-projects | Partial: labels and workflow-state settings exist, but a separate configurable project lifecycle status system was not established by the routes/catalog | Project statuses and label groups | Feature inside Projects |
| Saved issue, project, and initiative views with sharing scope, favorites, attached team/project views, filters, and durable URLs | https://linear.app/docs/custom-views | Partial: Board, dashboards, reports, and triage screens exist; no comparable saved-view builder or shared view catalog was found in inspected routes/catalog | Shared filtered views | Module |
| Cycle configuration: repeat schedule, duration, automatic upcoming cycles, team-specific behavior and capacity forecasting | https://linear.app/docs/use-cycles | Partial: Cycles module/screen exists; Linear’s team-specific configuration and auto-generation/forecast settings are not represented in the inspected settings inventory | Cycle schedules and capacity forecasts | Feature inside Cycles |
| Initiatives as roadmap groupings with initiative labels, priority, ownership and saved views | https://linear.app/docs/initiatives | Partial: an Initiatives screen and API module exist; the inspected settings list does not show initiative-level configuration, label groups, or saved initiative views | Initiative labels and views | Feature inside Initiatives |
| Team automations, reusable workspace automation templates, external webhook triggers, and configurable access to automation | https://linear.app/docs/automations | Partial: Projects has automation rules and webhooks. Linear additionally documents reusable automation templates and webhook-triggered agent workflows; equivalent coverage was not found in inspected sources | Reusable and webhook-triggered automations | Feature inside Automation |
| Configurable triage responsibility rotations, required fields before acceptance, snooze/decline/duplicate handling, and integrated customer-support intake | https://linear.app/docs/triage | Partial: Projects has a Triage screen, imports, and automation settings. Team-level intake rotation and the described triage controls/integrations were not found in the inspected settings/modules | Triage ownership and intake rules | Feature inside Triage |
| Structured issue forms and templates scoped to workspace/team, including required form fields, defaults, and use through integrations | https://linear.app/docs/issue-templates | Partial: a Templates settings page exists, but its description is “Reusable project blueprints”; comprehensive issue form templates and intake integration configuration were not found | Issue forms and team templates | Feature inside Templates |
| Project templates that can prebuild milestones, issues, lead, members, status, and initiatives at workspace or team scope | https://linear.app/docs/project-templates | Partial: Projects has reusable project blueprints; exact Linear template coverage and team/workspace scopes were not confirmed from the inspected page | Team and workspace project templates | Feature inside Templates |
| Personal notification matrix across desktop, mobile, email, and Slack, with per-category controls and digest timing | https://linear.app/docs/notifications | Partial: personal and workspace notification routes exist, but the channel-by-category and digest controls documented by Linear were not established | Channel-specific notification preferences | Feature inside Notifications |
| Personal appearance and interaction settings: custom themes, font size, cursor/link display, default home view, calendar week start, keyboard/comment behavior | https://linear.app/docs/account-preferences | Missing from the inspected Projects settings route inventory and module catalog | Personal appearance and interaction preferences | Module |
| API key governance: member key policy, scoped personal keys, team restriction, and admin-managed OAuth apps/webhooks | https://linear.app/docs/api-and-webhooks | Partial: Projects has integration clients and signed webhooks; the inspected settings do not evidence the same key permission model, team scoping, or OAuth app controls | Scoped API credentials and OAuth apps | Feature inside Integrations |
| Customer feedback linkage and customer request intake, including account tiers/statuses and integrations with support systems | https://linear.app/docs/customer-requests | Partial: Customers is a catalog module and API area; Linear-style requests attached to issues/projects and support-platform capture were not found in inspected screens | Customer requests on work items | Feature inside Customers |
| Collaborative workspace, team, project and issue documents with inline comments, subscriptions, and document templates | https://linear.app/docs/documents | Partial: Projects has a Documentation module and Docs screen. The Linear document templates and work-attached collaboration behaviors were not verified in the inspected routes/catalog | Work-attached documents and templates | Feature inside Documentation |

## Notion gaps

Notion sources reviewed: [workspace settings](https://www.notion.com/help/workspace-settings), [database properties](https://www.notion.com/help/database-properties), [database views, filters, sorts and groups](https://www.notion.com/help/views-filters-and-sorts), [database layouts](https://www.notion.com/help/layouts), [database templates](https://www.notion.com/help/database-templates), [database automations](https://www.notion.com/help/database-automations), and [sidebar navigation](https://www.notion.com/help/navigate-with-the-sidebar).

| Item | Source URL | Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- |
| General-purpose databases with user-defined properties/types, relations, formulas and rollups, independent of fixed Project/Issue schemas | https://www.notion.com/help/database-properties | Partial: Projects has custom modules, custom fields, and layouts, but these appear as extension of the product’s typed work model; a free-form relational database engine was not found | General-purpose relational databases | Module |
| Multiple views over shared data: table, board, timeline, calendar, list, gallery, charts and forms | https://www.notion.com/help/views-filters-and-sorts | Partial: app routes include Board, Calendar, Dashboards and Reports; flexible per-dataset view creation and view-specific configuration were not found | Configurable database views | Module |
| View-level property visibility, filters, sorting, grouping/subgrouping, advanced nested AND/OR filters, and open-page behavior | https://www.notion.com/help/views-filters-and-sorts | Partial: Projects pages and dashboards provide domain-specific displays; the inspected route/catalog evidence does not show this general view builder | View filters and display controls | Feature inside Configurable database views |
| Custom database page layouts with property groups, sections, pinned properties, and details-panel arrangement | https://www.notion.com/help/layouts | Partial: Projects has a Layouts settings page for “Which fields each form shows”; Notion’s per-record layout designer and property modules are broader | Record page layout designer | Feature inside Custom Data |
| Database templates with content, property defaults, rich blocks/subpages, and recurring scheduled templates | https://www.notion.com/help/database-templates | Partial: Projects has project blueprints/templates; general database templates, arbitrary page content, and recurring template generation were not found | Reusable record templates and schedules | Feature inside Custom Data |
| Database automations with property-change triggers, multi-action sequences, button-trigger integration, and workspace/database access rules | https://www.notion.com/help/database-automations | Partial: Projects has event-based automation rules; property-based database triggers and actions across arbitrary custom datasets were not found | Database property automations | Feature inside Automation |
| Forms attached to databases for collecting structured responses into records | https://www.notion.com/help/views-filters-and-sorts | Missing from the inspected Projects settings and app route/module inventory | Database forms | Feature inside Custom Data |
| User-defined sidebar tabs, show/hide/reorder sections and shortcuts, and workspace-defined sidebar presets for new members | https://www.notion.com/help/navigate-with-the-sidebar | Partial: Projects has a broad app navigation and module enablement settings; user/workspace-configurable tabs, reorderable navigation and onboarding presets were not found | Custom navigation and sidebar presets | Feature inside Settings |
| Searchable workspace settings that jump to matching controls, alongside permission-aware setting visibility | https://www.notion.com/help/workspace-settings | Missing from the inspected settings home; no settings search surface was found | Searchable settings directory | Feature inside Settings |
| Workspace identity and join controls: custom icon, allowed email domains, member requests and custom emoji governance | https://www.notion.com/help/workspace-settings | Partial: Projects has user, team, permission and access pages; these workspace branding, self-service join and custom emoji controls were not found | Workspace identity and membership controls | Feature inside Teams |
| Workspace security governance: page/member request policies, public publishing restrictions, cross-workspace duplication and export controls | https://www.notion.com/help/workspace-settings | Partial: Projects has member access/permissions routes, but the Notion workspace-level security controls were not represented in the inspected settings inventory | Workspace security policies | Feature inside Teams |

## Modules Projects should add

The module catalog currently contains no general-purpose database/views module and no personal appearance/preferences module. Candidate modules, subject to product ownership and scope decisions:

| Candidate module | Reason |
| --- | --- |
| Configurable Views | Linear and Notion both let users save/share tailored views; Projects currently exposes domain screens but no equivalent general view catalog/builder in the inspected catalog. |
| General-purpose Data | Notion’s user-defined relational databases span arbitrary records and properties; Projects Custom Data is the nearest existing foundation, so this may be an expansion rather than a separate module. |
| Workspace Administration | Workspace identity, policies, join controls, security, and member governance span current Teams/Users settings but are not clearly represented as a product module. |
| Customer Feedback Intake | Customers exists; customer request links, support-source capture, and triage intake could remain features within Customers and Triage rather than a new module. |

## Settings pages to build or expand

| Page or area | Recommendation | Evidence |
| --- | --- | --- |
| Settings home | Add settings search and a complete categorized, permission-aware directory of available settings. | Current `src/app/(app)/settings/page.tsx` is a short index page. |
| Workspace administration | Expand workspace identity, domains, join/guest/member controls, security policies, and settings governance. | Current settings routes include Teams, Users, and Integrations but no dedicated workspace/general/security administration pages. |
| Personal preferences | Add theme/appearance, home defaults, locale/calendar, navigation preferences, and detailed notification channel controls. | Current notifications and personal agents pages do not cover the Linear preference matrix or Notion sidebar controls. |
| Teams | Add team-specific workflow, status, label, hierarchy, member policy, and intake settings where applicable. | Teams pages exist, but surveyed Linear settings expose more team-scoped configuration. |
| Custom Data / Layouts | Extend custom modules/fields/layouts toward per-record views, relations, formulas, property groups, forms, and richer templates if general-purpose data is an intended product direction. | Existing pages cover field/module creation and form field layouts, not the full Notion database experience. |
| Templates | Distinguish project blueprint, work-item template, structured intake form, documentation template, and recurring template capabilities. | Existing Templates page describes project blueprints; Linear documents multiple scoped template kinds. |
| Automation | Extend trigger/action model to Custom Data and add reusable templates and secure webhook triggers where required. | Automation settings exist; Linear and Notion document broader triggers and use cases. |
| Notifications | Provide channel- and event-level preferences and timing/digest controls. | Existing Notifications route exists, but parity with Linear’s documented channel matrix was not confirmed. |

## Unverified claims and limits

- This report is an inventory comparison, not a complete product feature audit. Source code inspection was limited to the assigned settings routes, the two named module catalog files, API module directories, and top-level app route files.
- “Not found” and “partial” refer to that inspected evidence. A capability may exist elsewhere in code, behind a feature flag, or in a connected service.
- Linear and Notion capabilities can vary by plan, workspace role, rollout, and region. The source pages linked above may describe plan-dependent controls.
- Notion workspace settings documentation includes a stated limitation that some settings are plan-specific and some settings are still being added to its setting search.
- Linear’s exact current custom-field configuration and issue SLA settings were not included as separate rows because the first-party pages discovered in this survey did not establish the relevant details with enough precision. Treat any additional parity assumptions about those items as unverified.
- The Projects settings pages were inspected for route content and page-level signals; this was not a runtime UI review. No tests, builds, or lint commands were run, as instructed.

## Verification

| Check | Result |
| --- | --- |
| Enumerate `src/app/(app)/settings/**/page.tsx` | Observed 50 page files; all are listed above. |
| Inspect `sdk/src/settings-catalog.ts` and `sdk/src/product/modules.ts` | Observed 17 catalog modules and an empty preferences array for each generated catalog entry. |
| Check report path and changed files | Observed this report as the only changed file. |
| Tests, builds, and lint | Not run: the Brief is read-only research and explicitly prohibits test/build work. |
