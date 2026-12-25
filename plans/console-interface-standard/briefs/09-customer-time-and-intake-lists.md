# Customer, time, triage and custom module lists

Issue: PROJ-1300 · Plan: Console interface standard in Projects, Phase 9 · Report: `reports/09-customer-time-and-intake-lists.md`

## Objective

The remaining work lists follow the pattern of Phase 6, and custom modules get views over their own fields.

## Requirements

Requires Phase 6. Phases 7 and 8 may run at the same time; do not edit their files.

| List | Route | Resource key | Standard views (default first) |
| --- | --- | --- | --- |
| Customers | `/x/customers` | `projects.customers` | Active, Archived (footer), All |
| Engagements | same section | `projects.engagements` | Active, Completed, All |
| Client requests | same section | `projects.client-requests` | Open, Closed, All |
| Approvals | same section | `projects.approvals` | Waiting, Approved, Declined, All |
| Agreements, documents, renewals | same section | One key each | All, plus Due soon for renewals |
| Time entries | `/time`, project Time | `projects.time-entries` | My time, All time, Not submitted |
| Timesheet approvals | `/time/approvals` | `projects.timesheets` | Waiting, Approved, Rejected, All |
| Triage | `/triage` | `projects.triage` | All teams; team is a filter field in place of the `team` parameter |
| Inbox | `/inbox` | `projects.inbox` | Unread, All, Archived (footer) |
| Notifications | `/notifications` | `projects.notifications` | Unread, All |
| Captures | Inbox section | `projects.captures` | Open, Processed, All |
| Custom module records | `/m/[moduleKey]`, project module | `projects.module.<key>` | All, plus one per status |

- Read the real status values first and correct the table in the report where they differ.
- **Custom module fields.** `/view-fields` returns the module's fields with matching view types. The compiler reads values from the JSON record with typed casts. Field keys come from the module definition, never from the request. Test hostile field names and values.
- **Hosted customers.** When customers come from the 876 provider, the provider may not support a condition. Offer only the fields and sorts it can run. Never filter one loaded page. List what is missing in the report.
- **Money** keeps minor units and currency. Do not sort or total across currencies.
- **Time** keeps its totals. They come from the API for the whole filter, not the page.
- Client portal pages are for customers, not staff. They keep their own simple lists and take only the table look.
- `my-time-workspace.tsx` and `project-time-tab.tsx` use the older `features/time/ui/time-entry-table.tsx`. Move them to the one table and delete it.

## Out of scope

My Work, calendar layouts, request and engagement pages.

## Verification

- A private or client-hidden record does not appear in counts, group counts or field options
- Custom field tests, including a deleted field used by a saved view, which must show the repair state
- Database tests for the changed endpoints; typecheck; ESLint
- Screenshots of each list on desktop and phone
