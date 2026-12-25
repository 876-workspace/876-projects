# List view contract, storage and API queries

Issue: PROJ-750 · Plan: Console interface standard in Projects, Phase 3 · Report: `reports/03-list-views-contract-and-api.md`

## Objective

The Projects API stores list views and runs them on the server for Issues, Projects, Goals and Initiatives. Follow D03, D04, D05, D06 and D08. This phase changes no page.

## Check first

- `sdk/src/issue-filters.ts` exports `issueFilterSchema`, used by `issue-filter-query.ts`, `issues.service.ts`, `issues.repository.ts` and `linear-compat.filters.ts`.
- `goalListQuerySchema` in `work-structure.schemas.ts` requires `projectId` and has no paging, while `goal-list-data.tsx` pages goals 25 at a time. Find the route the page really uses and extend that one.
- Plans, Runs, Cycles and the rest are not in this phase. Phases 7 to 10 add them with the parts built here.

## Requirements

### 1. Contract

Copy these from 876 `packages/views/src/` to `sdk/src/views/`: `types/view.ts`, `schemas.ts`, `registry.ts`, `dates.ts`, `url.ts`, `collection-query.ts`, `collection-neighbours.ts` and `index.ts`, with `contract.test.ts`, `registry.test.ts` and `url.test.ts`. Export `./views` from `sdk/package.json` in the same form as `./customers`, including the `projects-source` condition.

Copy `prisma.ts` and its tests to `apps/api/src/platform/views/compile.ts`. It must not reach the browser bundle.

Add `sdk/src/list-views.ts`, exported as `@876/projects/list-views`:

```ts
export const listViewVisibilitySchema = z.enum(['private', 'organization'])
export const listViewSchema = z.strictObject({
  id: z.string(),
  resourceKey: resourceKeySchema,       // 'projects.issues'
  projectId: z.string().nullable(),
  ownerUserId: z.string(),
  ownerName: z.string().nullable(),
  owned: z.boolean(),
  name: z.string().trim().min(1).max(80),
  description: z.string().max(280),
  definition: viewDefinitionSchema,
  visibility: listViewVisibilitySchema,
  canEdit: z.boolean(),
  favoriteCount: z.number().int().min(0),
  revision: z.number().int().min(1),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})
```

The create input is `{ resource, projectId?, name, description?, definition, visibility? }`. The update input is a partial of name, description, definition and visibility, plus a required `expectedRevision`. Export `SavedViewConflictError` with the same behaviour as `packages/personalization/src/saved-views.ts`.

If a name longer than 80 characters exists today, allow 120 instead and say so.

### 2. Storage

Add `ProjectsListView`, mapped to `projects_list_views`, in `apps/api/prisma/schema/coordination.prisma`:

| Column | Type |
| --- | --- |
| `id`, `tenant_id`, `resource_key`, `owner_user_id`, `name` | text |
| `project_id` | text, nullable |
| `description` | text, default `''` |
| `definition` | jsonb |
| `visibility` | text, default `private` |
| `revision` | integer, default 1 |
| `created_at`, `updated_at` | bigint, Unix seconds |

Indexes: `(tenant_id, resource_key, project_id)` and `(tenant_id, owner_user_id)`. Write the migration by hand in the repository's style. It only adds the table.

### 3. Service and routes

`apps/api/src/modules/list-views/` holds schemas, repository, service, controller and routes, under `/v1/organizations/:organizationId/list-views`:

| Route | Behaviour |
| --- | --- |
| `GET /?resource=&projectId=` | The caller's own views and shared ones. With `projectId`, that project's views as well |
| `POST /` | Checks the definition against the resource's registry. Owner is the caller |
| `GET /:id` | 404 when the caller cannot see it |
| `PATCH /:id` | 409 `projects/list-view-conflict` when the revision differs; 403 when `canEdit` is false |
| `POST /:id/duplicate` | Any visible view, into a private copy |
| `DELETE /:id` | Same right as edit |

A view with a `projectId` needs read access to that project, for listing too. Use the caller handling of `coordination.viewer.ts`: `canEdit` is owner, or shared and `canEditProjects(viewer)`. Without an acting user, only shared views are readable and none can be created. Add the SDK resource `projects.listViews` beside `resources/saved-views.ts`.

### 4. Resource definitions

Add `sdk/src/views/resources/issues.ts`, `projects.ts`, `goals.ts` and `initiatives.ts`, each a `defineResourceViews` call. Follow 876 `packages/platform/src/views/users.ts`.

Issue fields map from `ISSUE_FILTER_FIELDS`:

| Field | Type | Groupable |
| --- | --- | --- |
| `title` | text | no |
| `status` (workflow state), `category`, `priority`, `type`, `workKind` | enum | yes |
| `assignee`, `creator` | relation (accepts `current-user`) | assignee only |
| `project`, `team`, `goal`, `cycle`, `release` | relation | yes |
| `label` | relation | no |
| `parent` | relation, with `is-empty` and `is-not-empty` | no |
| `estimate` | number | no |
| `dueDate`, `createdAt`, `updatedAt`, `completedAt` | date, stored as `unix-seconds` | no |
| `blocked`, `archived`, `hasDevelopmentLink`, `agentActive`, `needsVerification` | boolean | no |

The columns are today's `ISSUE_DISPLAY_PROPERTIES`. `sortable` covers today's `ISSUE_ORDERS`; keep their tie-breaks and the present behaviour of the priority and manual orders. The standard views for Issues are in D05. The other three resources:

- **Projects**: every field of `projectViewFilterSchema`. Standard views from the portfolio's present status options. Default Active.
- **Goals**: project, team, owner, status, target date. Views: Active (default), Completed, Canceled, All.
- **Initiatives**: every field of `initiativeViewFilterSchema`. Standard views from the present options. Default Active.

Workflow states, labels, teams, people and custom fields differ per organization, so `/view-fields` returns them.

### 5. Query execution

Write one helper in `apps/api/src/platform/views/`:

```ts
resolveListQuery({ resource, resourceKey, fieldMap, sortMap, query, viewer, scope })
// -> { where, orderBy, error: null } | { error: ProjectsError }
```

It decodes `view`, `filter` and `sort`, reads a saved view under the viewer, combines them by D08, compiles, and adds scope outside the filter. Any failure returns 400 with the `views/…` code. An unknown or hidden saved view returns 404. Never fall back to an unfiltered list.

Add it to the four list endpoints, plus `GET …/counts` and `GET …/view-fields` for each. Match the response shapes of Console `lib/client/resource-views.ts`. Counts for all standard views run as one grouped or batched query, not one per view.

Replace `issueFilterToPrismaWhere` with a field map that calls the existing condition builders for the special fields. `linear-compat.filters.ts` builds a `ViewGroup`. Delete `sdk/src/issue-filters.ts` only when no web file imports it; that is Phase 6. Mark it in the report.

The older query fields (`status`, `assignee`, `goalId` and so on) stay on the API for the CLI, MCP and other server callers. Combining them with `view` or `filter` returns 400.

### 6. Moving stored views

Write `apps/api/scripts/copy-list-views.ts`:

- Default is a dry run that prints counts per subject type, and each row it cannot convert with the reason.
- `--apply` inserts converted rows with their existing ID, and skips IDs already there.
- `personal` becomes `private`; `shared` becomes `organization`. Team and initiative scopes have no column: turn them into a filter condition where the field exists, and list the rest.
- It moves preference keys: `issues.status` and `project-issues.status` to `projects.issues`, `projects.status` to `projects.projects`, `goals.status` to `projects.goals`, `initiatives.status` to `projects.initiatives`, `plans.status` and its variants to `projects.plans`. `system:workspace` becomes `system:all`.
- It deletes nothing.

## Out of scope

Web pages, removal of old rows, the other lists.

## Verification

- Unit tests: each special issue field against the SQL it produced before; the filter tree limits; relative dates in the viewer's time zone
- Database tests (`test:issues-db`, `test:coordination-db`): a filter cannot reach another project or tenant; a private view of another person is 404 as a `view` reference; 409 on an old revision; paging with sorting returns every record once
- The conversion script on fixture rows of all four subject types, run twice
- Typecheck of the SDK, API, MCP and web app; `pnpm check:database`
