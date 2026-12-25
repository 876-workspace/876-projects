# Report: Runs, plan, report and decision lists

Phase 8. Brief: `briefs/08-delivery-lists.md`.

## Summary

Runs, Plans, Execution reports, Decisions, Releases, Reviews, Verification and AI models run on the views, table and phone rows of Phase 6. Their filters, sort, search and paging run in the API. The Runs page stays current without moving a row. The other AI catalogue lists and the fleet load table use the shared table. The old filter bars, plan views and spreadsheet table are gone.

## Changes

- **Runs** (`/runs` and a project's Runs) lists the runs of issues. Open runs are read again every 30 seconds by ID, and each newer copy takes the place of its older one. Nothing moves, joins or leaves while a person reads. The footer adds up the page: runs, average duration, cost, tokens and tasks. Lifecycle health and Review quality stay under the list.
- **Plans** has views for each status. The primary plan has a marker. The plan's lineage and the way to replace a plan are on the plan's own page, as before.
- **Execution reports** filters by model, harness, provider, route, role, kind, result, project and date. The links from the AI delivery report open the list with the right filter.
- **Decisions** marks proposed decisions with "Needs review" in every view. A person who may edit issues accepts or rejects one from the row's menu, with a note. Decisions kept in Git stay read only.
- **Releases** has the unit, channel, production state and number of changes. The panel over the list shows what waits for a unit's next release and prepares it. Two selected releases of one unit can be compared.
- **Reviews** lists behaviour changes. A person who may maintain docs marks one change or several as reviewed. A row opens that day's digest.
- **Verification** reads acceptance criteria and checks as one list.
- **AI models** has the catalogue's search in the list's search box, and its ability filters as filter fields.
- Providers, harnesses, plans, and the models of a developer or family use `DataTable`. `completeColumns` makes the columns of a table that holds every row, so the browser sorts it.
- `queue-load-table.tsx` uses `DataTable` with client sorting. Its columns are made once, so a refresh keeps the focus.
- `DataTable` no longer has the spreadsheet look, row numbers or phone footer figures that only Runs used. A list on views can have a footer.
- One name for each decision status: the web app reads the SDK's labels. "Replaced" is now "Superseded" everywhere.

## Standard views, corrected against the SDK

| List              | Views, default first                             | Difference from the Brief                                                         |
| ----------------- | ------------------------------------------------ | --------------------------------------------------------------------------------- |
| Runs              | All, Running, Needs attention, Completed, Failed | Running is planning, implementing or verifying                                    |
| Plans             | Active, Draft, Completed, Superseded, All        | A plan cannot be canceled; it is superseded. A plan without a status is a draft   |
| Execution reports | All, Final, Partial                              | A report is partial, final or superseded. An interrupted run leaves a partial one |
| Decisions         | Accepted, Open, Superseded, All                  | Open is `proposed`. Rejected ones are in All                                      |
| Releases          | All, Planned, Released                           | Planned is draft or candidate. Withdrawn ones are in All                          |
| Reviews           | Open, Resolved, All                              | A change is open until a person reviews it                                        |
| Verification      | Waiting, Passed, Failed, All                     | Waiting is `pending`. Waived and skipped ones are in All                          |
| AI models         | Active, Retired, All                             | Retired is legacy, deprecated or retired                                          |

## Changed files

| Area    | Files                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Lists   | `src/features/lists/{runs,reports,plans,decisions,releases,reviews,verification,ai-models}-list.tsx`, `live-rows.tsx`, `agent-cell.tsx`, `decision-review-dialog.tsx` and the shared parts beside them                                                                                                                                                                                                                                                                   |
| Pages   | `src/app/(app)/{runs,review,reports/runs,runs/ai-catalog}/(list)/**`, `projects/[projectId]/{runs,plans,decisions,releases,review,verification}/(list)/**`, `review/daily`, `projects/[projectId]/review/daily`, `runs/ai-catalog/{providers,harnesses,plans}`                                                                                                                                                                                                           |
| Design  | `design-system/data/{complete-table,data-table,table-view}.tsx`, `resource-list/phone-list-body.tsx`                                                                                                                                                                                                                                                                                                                                                                     |
| API     | `modules/delivery/{run,execution-report,decision,verification}-view.ts`, `plans/plan-view.ts`, `releases/release-view.ts`, `behaviour/review-view.ts`, `ai-catalog/ai-model-view.ts`, `list-views/{resource-list,project-scope}.ts`, migration `20261225060000_delivery_list_indexes`                                                                                                                                                                                    |
| SDK     | `views/resources/{runs,plans,execution-reports,decisions,releases,reviews,verification,ai-models}.ts`, `list-rows.ts`, `list-views.ts`                                                                                                                                                                                                                                                                                                                                   |
| Deleted | `runs-workspace`, `runs-grid*`, `report-library-*`, `report-model-filter-picker`, `plan-filter-bar`, `plan-saved-views`, `plan-saved-view-actions`, `plan-status-views`, `api/projects/[projectId]/plan-views/`, `project-plan-tab-view`, `project-runs-view`, `project-verification-view`, `decision-inbox-view`, `decision-log`, `releases-view`, `catalog-model-list`, `catalog-search-bar`, `project-{runs,verification}.service.ts`, `sdk/src/project-execution.ts` |

## Query plans

Measured with `auto_explain` on PostgreSQL 16 with two organizations, 60,000 runs, 180,000 executions, 120,000 reports, 120,000 checks, 360,000 usage rows and 30,000 changes. Each line is every query of one page of 25 rows, as an admin.

| Request                                     | Before the indexes                           | After                                             |
| ------------------------------------------- | -------------------------------------------- | ------------------------------------------------- |
| Runs, All                                   | 31 ms, sorts every run of the organization   | 1 ms, reads `(tenant_id, created_at)` backwards   |
| Runs, Running                               | 23 ms                                        | 1 ms                                              |
| Runs, Needs attention                       | 226 ms, scans executions, checks and issues  | 16 ms, finds failures by `(tenant_id, status)`    |
| Runs of one project                         | 18 ms                                        | 2 ms, `(tenant_id, project_id, created_at)`       |
| Runs, next page from the middle             | 23 ms                                        | 4 ms                                              |
| Runs, sorted by Updated                     | Sorts every run                              | 1 ms, `(tenant_id, updated_at)`                   |
| Runs, sorted by Title                       | 21 ms, sorts 30,000 runs in memory           | The same; no index, because few people sort by it |
| Runs, counts of every view                  | 284 ms                                       | 257 ms, of which 200 ms counts Needs attention    |
| Reports: All, Partial, by model, by project | 1 to 5 ms, reads `(tenant_id, submitted_at)` | The same; no new index                            |
| Reviews, Open                               | 8 ms, sorts every change                     | Under 1 ms, `(tenant_id, created_at)`             |

Usage of the runs on a page was a scan of the organization's usage; `(tenant_id, run_id)` makes it a lookup. The migration drops `(tenant_id, project_id)` on runs, which the new index covers.

## Verification

| Check                                                     | Command                                                                      | Result                                                         |
| --------------------------------------------------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Whole web test suite                                      | `npx vitest run`                                                             | Pass: 4,790                                                    |
| API modules changed here                                  | `npx vitest run src/modules/{...} src/platform`                              | Pass: 2,299; 337 need a database and are skipped here          |
| API on a local PostgreSQL 16: views, coordination, issues | `npx vitest run --config vitest.{projects,coordination,issues}-db.config.ts` | Pass: 156; 1 fails on the base branch too                      |
| Module boundaries and the integration document            | `npx vitest run src/modules/__tests__ src/modules/integration`               | Pass, after a fix pushed later to this pull request            |
| Project access matrix                                     | `npx vitest run --config vitest.knowledge-db.config.ts src/http`             | 3 pass, including the new lists; 2 fail on the base branch too |
| SDK tests                                                 | `cd sdk && npx vitest run`                                                   | Pass: 2,038                                                    |
| Typecheck: web app, API, SDK, MCP, CLI                    | `tsc --noEmit` in each                                                       | Pass                                                           |
| ESLint on changed files                                   | `npx eslint`                                                                 | Pass                                                           |
| Production build                                          | `pnpm build:next`                                                            | Pass                                                           |
| Browser specs and screenshots                             |                                                                              | Not run: no browser in this environment                        |

These fail without this change too:

- `project-foundations.integration.test.ts`: "removes archived and moved Issues and stops crediting reopened work in progress history"
- `project-access-matrix.integration.test.ts`: "accounts for every mounted GET route" (72 routes of other features are not listed) and "enforces the one access function across every project-scoped GET route" (`milestone-promotions/origin` answers 200)

## Deviations

- `/runs` used to list live agent sessions, not runs, though its resource is runs. It now lists runs of issues, finished ones included. Live sessions are on Agents and the fleet pages, as before. The choice between list and grid, and the session details beside the list, are gone with the old page.
- `/review` was the daily digest, and nothing listed reviews. The list of behaviour changes takes its place, and the digest is at `/review/daily`, with a button on the list. Links in notifications go to the digest.
- Runs sort by created, updated, title and status. Duration, cost and tokens are worked out from other records when a page is read, so the database cannot sort by them. They also cannot be sorted within one page, which would mislead.
- Runs are ordered by when they were created, not when they last changed, so a run keeps its place while it works.
- Verification sorts only by Updated, because criteria and checks are two tables. It leaves out the work of canceled issues and runs, as progress counts do.
- The catalogue's "Matched effort" line is gone. The matching models still show their efforts.
- The API still accepts older saved views of plans, though no page makes or reads them now. Removing that code was held back by a safety check on access rules, so it stays as it was.
- The endpoints and SDK methods behind the old project Runs and Verification tabs are deleted, because nothing else read them.

- Two coordination database tests wrote older project views, which Phase 7 refuses. They failed since that phase and now seed the older rows they check. This phase corrects them.

## Known limitations

- Run totals in the footer cover the page, as before, and say so.
- A run that starts while the page is open shows after a refresh.
- The compare action needs the table, so it is not on a phone.
- The migration builds seven indexes. On a large database, run it at a quiet time: PostgreSQL blocks writes to each table while its index is built.
- The tables on the catalogue's own record pages (one model, provider or harness) keep their markup until Phase 11.

## Follow-up actions

- Take the screenshots of each list on desktop and phone.
- Decide whether `/review` should open the list or the digest.
- Repair `project-access-matrix.integration.test.ts`: it fails without this change too (see Verification).
