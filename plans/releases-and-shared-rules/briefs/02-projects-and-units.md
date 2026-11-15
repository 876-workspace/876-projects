# Phase 02: Projects, Software entities and repositories in 876

**Worker:** Claude Code subagent, Sonnet, effort low. **Tools:** the `876-projects` MCP server only. No repository edits.
**Output:** the report only.

## Goal

Every service, product and shared library has a Project; every release unit is a Software entity bound to its package
and deployment; cross-Project dependencies are relations; both repositories are registered.

## Rules

- Search before creating (`projects_list`, `software_entities_list`). Never create a duplicate. If something similar
  exists, use it and say so in the report.
- Names and keys exactly as in the tables below. Descriptions exactly as given.
- Software entities: `reviewState: accepted`, `evidenceSource: repository`, `confidence: high`,
  `verificationState: observed`, `docDepth: stub`.

## Step 1: repositories

`repositories_create` twice:

- name `876-projects`, url `https://github.com/876-workspace/876-projects`, providerKey `github`, defaultBranch `main`.
- name `876`, url `https://github.com/876-workspace/876`, providerKey `github`, defaultBranch `main`.

Record both ids.

## Step 2: Projects

Create these with `project_create` (status `active`). Description is one sentence, given here.

| Name                | Key  | Description                                                                                                                |
| ------------------- | ---- | -------------------------------------------------------------------------------------------------------------------------- |
| 876 Core            | CORE | Identity, organizations, app access, flags and provisioning (Core API), and the foundation packages every product imports. |
| 876 Billing         | BILL | Money: plans, subscriptions, invoices, payments and finance records (Billing API and worker) and the Billing SDK.          |
| 876 Documents       | DOC  | Document generation and storage of rendered documents (Documents API) and its SDK.                                         |
| 876 Work            | WORK | Tasks, reminders, calendars, events and My Work (Work API), its SDK and the Calendar widget.                               |
| 876 Time            | TIME | Time entries and timers (Time API) and its SDK.                                                                            |
| 876 CRM             | CRM  | Customers and requests (CRM API) and its SDK.                                                                              |
| 876 Communications  | COMM | Email, SMS and notifications (Communications API) and its SDK.                                                             |
| 876 Storage         | STOR | File storage (Storage API) and its SDK.                                                                                    |
| 876 Widgets         | WID  | The widget platform (Widgets API) and the widget SDK.                                                                      |
| 876 Personalization | PERS | User personalization (Personalization API) and its SDK.                                                                    |
| 876 UI              | UI   | The shared design system used by every 876 app.                                                                            |
| 876 Enterprise      | ENT  | The Enterprise app.                                                                                                        |
| 876 Account         | ACCT | The 876 account site (`apps/876`).                                                                                         |

If a key is taken, stop and report; do not choose another.

## Step 3: Software entities

For each row, `software_entity_upsert` in the Project named, with the binding listed. `kind`/`profile` as given. The
`key` is the last column.

| Project | Name                 | Kind / profile          | Bindings (repository `876` unless marked)                                   | Key                   |
| ------- | -------------------- | ----------------------- | --------------------------------------------------------------------------- | --------------------- |
| CORE    | Core API             | service / http-api      | path `apps/api` entry-point; package `@876/api`; deployment-unit `apps/api` | `core-api`            |
| CORE    | @876/core            | package / sdk-library   | path `packages/core`; package `@876/core`                                   | `pkg-core`            |
| CORE    | @876/account         | package / sdk-library   | `packages/account`; `@876/account`                                          | `pkg-account`         |
| CORE    | @876/platform        | package / sdk-library   | `packages/platform`; `@876/platform`                                        | `pkg-platform`        |
| CORE    | @876/server          | package / sdk-library   | `packages/server`; `@876/server`                                            | `pkg-server`          |
| CORE    | @876/telemetry       | package / sdk-library   | `packages/telemetry`; `@876/telemetry`                                      | `pkg-telemetry`       |
| CORE    | @876/data-protection | package / sdk-library   | `packages/data-protection`; `@876/data-protection`                          | `pkg-data-protection` |
| BILL    | Billing API          | service / http-api      | `apps/billing-api`; `@876/billing-api`; deployment-unit `apps/billing-api`  | `billing-api`         |
| BILL    | Billing worker       | worker / worker-job     | `apps/billing-worker`; `@876/billing-worker`                                | `billing-worker`      |
| BILL    | @876/billing         | package / sdk-library   | `packages/billing`; `@876/billing`                                          | `pkg-billing`         |
| DOC     | Documents API        | service / http-api      | `apps/documents-api`; deployment-unit                                       | `documents-api`       |
| DOC     | @876/documents       | package / sdk-library   | `packages/documents`                                                        | `pkg-documents`       |
| WORK    | Work API             | service / http-api      | `apps/work-api`; deployment-unit                                            | `work-api`            |
| WORK    | @876/work            | package / sdk-library   | `packages/work`                                                             | `pkg-work`            |
| WORK    | @876/work-widget     | package / sdk-library   | `packages/work-widget`                                                      | `pkg-work-widget`     |
| TIME    | Time API             | service / http-api      | `apps/time-api`; deployment-unit                                            | `time-api`            |
| TIME    | @876/time            | package / sdk-library   | `packages/time`                                                             | `pkg-time`            |
| CRM     | CRM API              | service / http-api      | `apps/crm-api`; deployment-unit                                             | `crm-api`             |
| CRM     | @876/crm             | package / sdk-library   | `packages/crm`                                                              | `pkg-crm`             |
| COMM    | Communications API   | service / http-api      | `apps/communications-api`; deployment-unit                                  | `communications-api`  |
| COMM    | @876/communications  | package / sdk-library   | `packages/communications`                                                   | `pkg-communications`  |
| STOR    | Storage API          | service / http-api      | `apps/storage-api`; deployment-unit                                         | `storage-api`         |
| STOR    | @876/storage         | package / sdk-library   | `packages/storage`                                                          | `pkg-storage`         |
| WID     | Widgets API          | service / http-api      | `apps/widgets-api`; deployment-unit                                         | `widgets-api`         |
| WID     | @876/widgets         | package / sdk-library   | `packages/widgets`                                                          | `pkg-widgets`         |
| PERS    | Personalization API  | service / http-api      | `apps/personalization-api`; deployment-unit                                 | `personalization-api` |
| PERS    | @876/personalization | package / sdk-library   | `packages/personalization`                                                  | `pkg-personalization` |
| UI      | @876/ui              | package / sdk-library   | `packages/ui`                                                               | `pkg-ui`              |
| INV     | Invoice app          | application / generic   | `apps/invoice`; `@876/invoice-app`; deployment-unit                         | `invoice-app`         |
| INV     | @876/invoice         | package / sdk-library   | `packages/invoice`                                                          | `pkg-invoice`         |
| CONS    | Console app          | application / generic   | `apps/console`; `@876/console-app`; deployment-unit                         | `console-app`         |
| CONS    | @876/console         | package / sdk-library   | `packages/console`                                                          | `pkg-console`         |
| ENT     | Enterprise app       | application / generic   | `apps/enterprise`; deployment-unit                                          | `enterprise-app`      |
| ACCT    | Account site         | application / generic   | `apps/876`; `@876/app`; deployment-unit                                     | `account-app`         |
| CLOUD   | Projects Cloud host  | application / generic   | `apps/projects`; `@876/projects-hosted-app`; deployment-unit                | `cloud-host`          |
| CLOUD   | @876/projects-hosted | package / sdk-library   | `packages/projects-hosted`                                                  | `pkg-projects-hosted` |
| PROJ    | Projects web         | application / generic   | repository `876-projects`: path `.`, `@876/projects-app`; deployment-unit   | `projects-web`        |
| PROJ    | Projects API         | service / http-api      | `876-projects`: `apps/api`, `@876/projects-api`; deployment-unit            | `projects-api`        |
| PROJ    | @876/projects        | package / sdk-library   | `876-projects`: `sdk`, `@876/projects`                                      | `pkg-projects`        |
| PROJ    | @876/projects-mcp    | package / tool-contract | `876-projects`: `mcp`, `@876/projects-mcp`                                  | `pkg-projects-mcp`    |
| PROJ    | @876/agent-runtime   | package / cli           | `876-projects`: `cli`, `@876/agent-runtime`                                 | `pkg-agent-runtime`   |

The remaining `packages/projects-*` packages in the monorepo are added to CLOUD as packages with keys
`pkg-<name without @876/>`.

Each summary: one sentence, "<What it is>. Released as <package name or 'the <app> deployment'>." For services:
"<Service> API. Deployed on its own; clients use <SDK package>."

## Step 4: relations

From the package graph in `plans/releases-and-shared-rules/research/evidence.md` (section "Package graph"): for every
"A depends on B" where both are entities above, add on A a relation `uses` to B (`toProject` when B is in another
Project). For each service and its SDK, add one relation on the SDK: `consumes` → the service API. Add nothing on the
API side. At most 20 relations per call; split calls.

## Done when

Report lists: repository ids, Project ids and keys (created or reused), entity ids per key, relations added, anything
skipped and why.
