# Report: Customer, time, triage and custom module lists

Phase 9. Brief: `briefs/09-customer-time-and-intake-lists.md`.

## Summary

The customer lists, time entries, timesheets, Triage, the Inbox, notifications and custom module records run on the views, table and phone rows of Phase 6. Their filters, search, sort and paging run in the API. A custom module gets views over its own fields.

## Changes

- **Custom modules** (`/m/<key>` and a project's modules) build their views from the module's definition: All, and one view for each status. Field keys come from the definition. The API reads values from the record's own typed columns, so there is no cast from text. A saved view that uses a deleted field shows the repair state and no rows. The board, gallery, timeline and calendar stay, and show the same page as the table.
- **Customers** asks the billing provider for each page. The API adds the counts of engagements and links, without projects the caller can't open. Engagements, client requests, approvals, agreements, documents and renewals are lists of this app's own records, with the customer's name from billing.
- **Renewals** reads agreements that expire and warranties that end as one list, in the database.
- **Time entries** (`/time` and a project's Time) open on My time. The footer totals every entry the filter matches. The week card starts a timesheet, and its links filter the list by date.
- **Timesheet approvals** approves and rejects from a row or for a selection.
- **Triage** shows every team in one list, with the team as a filter. The keys J, K, 1, 2, 3 and H work on the focused issue.
- **Inbox** is the list of captures. **Notifications** marks one, several or all as read.
- Forms for new and changed records open in a dialog. Their pickers search in the API.
- The client portal's invoices take the shared table look. Nothing else there changed.
- Text filters and the search of a list treat `%` and `_` as plain characters. Before, `50%` also found `500`.

## Standard views, corrected against the SDK

| List                  | Views, default first                     | Difference from the Brief                                                                   |
| --------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------- |
| Customers             | Active, All, Archived (footer)           | None                                                                                        |
| Engagements           | Active, Completed, All                   | Draft, paused and canceled ones are in All                                                  |
| Client requests       | Open, Closed, All                        | A request is open while its decision is pending                                             |
| Approvals             | Waiting, Approved, Declined, All         | Approved includes approved with conditions                                                  |
| Agreements, documents | All                                      | None                                                                                        |
| Renewals              | All, Due soon                            | Due soon is the next 30 days                                                                |
| Time entries          | My time, All time, Not submitted         | None                                                                                        |
| Timesheets            | Waiting, Approved, Rejected, All         | None                                                                                        |
| Triage                | All teams                                | None                                                                                        |
| Inbox and captures    | Inbox, Promoted, All, Discarded (footer) | One list. A capture is in the inbox, promoted or discarded; there is no separate read state |
| Notifications         | Unread, All                              | None                                                                                        |
| Custom module records | All, then one for each status            | None                                                                                        |

## What the 876 provider can't do

The provider answers a page of customers by status and by search text. It has no other filter, no sort and no groups, so the list offers none. When it gives no total, the views show no count.

## Changed files

| Area    | Files                                                                                                                                                                                                                                                                                                                                                                   |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lists   | `src/features/lists/{customers,engagements,client-requests,approvals,agreements,customer-documents,renewals,time-entries,timesheets,triage,captures,notifications,records}-list.tsx`, `record-layouts.tsx`, `record-values.tsx`, `form-*.tsx`, `record-picker.tsx`, `customer-*.tsx`, `load-module.ts`                                                                  |
| Pages   | `src/app/(app)/{inbox,triage,notifications,time,time/approvals}/(list)/**`, `x/customers/(list)`, `x/customers/{engagements,requests,approvals,agreements,documents,renewals}/(list)/**`, `m/[moduleKey]/(list)`, `projects/[projectId]/{time,m/[moduleKey]}/(list)/**`                                                                                                 |
| Time    | `src/features/time/components/{time-week,timesheet-card,time-period}*`                                                                                                                                                                                                                                                                                                  |
| API     | `modules/customers/{customer-lists,customer-directory-list,customer-list-parts,renewal-list}.ts`, `time/time-lists.ts`, `work-structure/triage-list.ts`, `captures/capture-list.ts`, `automation/notification-{list,scope}.ts`, `custom-modules/{custom-record-list,module-access}.ts`, `platform/views/table-union.ts`, `list-views/resource-list.ts`                  |
| SDK     | `views/resources/{customers,time,intake,custom-modules}.ts`, `customer-list-rows.ts`, `list-rows.ts`, `list-views.ts`                                                                                                                                                                                                                                                   |
| Deleted | `features/triage`, `features/time/ui/time-entry-table.tsx` and the older time tabs, `features/projects/{my-time-workspace,project-time-tab,weekly-time-entry,time-approval-workspace}`, the older customer list views, `record-collection-views`, `record-view-query`, `custom-modules/record-list.tsx`, `automation/notification-list.tsx`, `lib/notification-mappers` |

## Verification

| Check                                                     | Command                                                                      | Result                                                                |
| --------------------------------------------------------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Whole web test suite                                      | `npx vitest run`                                                             | Not finished when this pull request was opened                        |
| Whole API unit suite                                      | `cd apps/api && npx vitest run`                                              | Not finished when this pull request was opened                        |
| API on a local PostgreSQL 16: views, coordination, issues | `npx vitest run --config vitest.{projects,coordination,issues}-db.config.ts` | Pass: 180; 1 fails on the base branch too                             |
| Project access matrix                                     | `npx vitest run --config vitest.knowledge-db.config.ts src/http`             | 3 pass; 2 fail on the base branch too, and name none of the new lists |
| SDK tests                                                 | `cd sdk && npx vitest run`                                                   | Not finished when this pull request was opened                        |
| Typecheck: web app, API, SDK, MCP, CLI                    | `tsc --noEmit` in each                                                       | Pass                                                                  |
| ESLint on changed files                                   | `npx eslint`                                                                 | Pass                                                                  |
| Production build                                          | `pnpm build:next`                                                            | Not finished when this pull request was opened                        |
| Browser specs and screenshots                             |                                                                              | Not run: no browser in this environment                               |

The database tests cover hidden and private records in rows, counts, group counts and field options for every list, hostile field names and values, and a deleted field in a saved view.

These fail without this change too:

- `project-foundations.integration.test.ts`: "removes archived and moved Issues and stops crediting reopened work in progress history"
- `project-access-matrix.integration.test.ts`: "accounts for every mounted GET route" (65 routes of other features are not listed) and "enforces the one access function across every project-scoped GET route" (`milestone-promotions/origin` answers 200)

## Deviations

- There is no `projects.inbox` key. The Inbox page is the list of captures, so it uses `projects.captures`.
- The chart layout of custom modules is gone. The module's Reports page draws the same charts over all records.
- `my-time-workspace.tsx` and `project-time-tab.tsx` were deleted, not moved to the new table: the two pages are lists now.
- The week card on `/time` replaces the table for a period. Its links filter the list by date.
- Key 1 in Triage accepts at once. "Accept and assign…" in the row's menu opens the details.
- Approvals can't be filtered by engagement, because an approval stores only its subject. A change order's link opens all approvals.
- `/time/approvals` lists every person's timesheets. The older page read only the approver's own.
- A timesheet that holds only projects the viewer can't open is hidden from them.

## Known limitations

- Custom fields of a module can be filtered, and choice fields grouped, but none can be sorted.
- The search of a module's records reads the title only.
- Times are typed and shown in UTC, as the older pages did.
- The billing contact of an engagement, the subject of an approval and the file of a document are still typed as an ID.
- The record pages of a customer and an engagement keep their own tables until Phase 11.

## Follow-up actions

- `automation.controller.ts` lets a member mark another person's notification as read when they know its ID.
- The older custom module routes trust the role header of a delegated worker (`custom-modules.controller.ts`).
- The older customers endpoint still counts links to hidden projects.
