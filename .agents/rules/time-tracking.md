# Unified Time Tracking

**Read when:** changing timers, timesheets, approvals, rates, or time-to-invoice.

**Skip when:** the task does not involve timers, timesheets, approvals, rates, or time-to-invoice.

Read this before adding or changing anything that records, approves, prices, or
renders time worked: a timer, timesheet, time entry, hourly rate, or
time-to-invoice flow. Core/Billing/Time service implementations remain upstream in the monorepo.

## One owner per question

| Question                  | Owner         | Package / service                    |
| ------------------------- | ------------- | ------------------------------------ |
| Did work happen?          | 876 Time      | upstream Time API, `@876/time`       |
| Project and Issue context | 876 Projects  | `apps/projects-api`, `@876/projects` |
| What is it worth?         | Billing       | upstream Billing API, `@876/billing` |
| How is it shown?          | Projects host | `@876/time-ui`, host adapters        |

## Rules

- **One timer engine.** A running timer is an entry with `endedAt IS NULL`, owned
  by the Time service with one running entry per worker. Do not add a second
  timer, stopwatch, or timesheet engine — in an app, a service, or a package.
  Hosts mount `@876/time-ui`'s timer control and hydrate it from Time.
- **No finance-local time records.** Retained finance services and hosts must
  not store time entries, hours as their own source of truth, or timesheet and
  approval tables. Billing keeps only a priced snapshot
  (`billing_time_billings`) plus its invoice allocations.
- **No money in Time.** Time entries carry no `billable` flag, rate, customer, or
  invoice column and no currency; its schemas reject those keys. Rates,
  rounding to money, write-offs, and invoice lines belong to Billing.
- **Projects owns work context.** Resolve Projects and Issues through
  `apps/projects-api` and `@876/projects`. Preserve persisted opaque context
  values (`projects/work-item|<id>`, `projects/project|<id>`) where still used;
  do not rename durable IDs as part of a terminology edit. Goals group Issues;
  agent sessions and RunTasks are execution evidence, not billable time entries.
  Context does not own pricing or invoicing.
- **One writer per approval.** Internal approval is a Time timesheet transition;
  an entry's `approvalStatus` is a locked mirror, never written directly.
  Customer approval is a Billing packet that never touches Time's state.
- **Hosts are surfaces.** Every browser mutation goes through the host's own
  `src/app/api/` route (auth, module gate, permission), then one bounded call
  through `@876/time` or `@876/billing`. Presentation comes from the shared
  packages; never fork a panel, table, or form into one app.
- **Attestation is server-side.** A host that invoices time re-reads the entries
  from Time and passes only verified approved ids; Billing rejects unapproved
  rows regardless of the caller's claim.
- **Permissions live with the owner.** Time actions use the `876-time` catalog
  (`time.view`, `time.log`, `time.view-team`, `time.approve`, `time.manage`),
  granted by a role. Do not add a `time.*` or timesheet permission to another
  app's catalog to bypass the Time service.

## Adding a capability

1. Decide which question it answers (table above) and put it in that owner.
2. If it is presentation, add it to `@876/time-ui` (time) or the Billing UI
   package (money) and wire it in every host that needs it.
3. If it introduces a fact or a transition, add it to the owning service behind
   its typed client; never to a host BFF or a parallel table.
4. Keep timestamps Unix seconds and money in integer minor units.

Inspect `packages/time`, `packages/time-ui`, and the Projects host adapters for
local client/presentation contracts. Time and Billing services are upstream;
changing a client does not establish deployment of an upstream capability.
