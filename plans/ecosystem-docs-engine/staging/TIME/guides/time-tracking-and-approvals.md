---
title: How 876 Time works
summary: How work time is recorded, internally approved, client-approved, priced, and turned into invoices across Time, Projects, Billing, and Invoice.
layer: guides
kind: concept
sources:
  - apps/time-api/src/modules/time/time.routes.ts
  - apps/time-api/prisma/schema/time.prisma
  - apps/billing-api/prisma/schema/billing-project.prisma
  - apps/billing-api/prisma/schema/client-approval.prisma
  - packages/ui/src/time/timer-control.tsx
replaces:
  - /root/projects/876/docs/time-tracking.md
---

# How 876 Time works

876 Time separates the record that work happened from project structure and commercial pricing. Four planes collaborate through explicit contracts without sharing database tables.

## Definition

| Plane | Owns | Never owns |
| --- | --- | --- |
| **Time** | The fact that work happened: time entries, running timers, internal timesheets, approval events, and time preferences. | Rates, customers, invoices, money, or project structure. |
| **Projects** | Project context: projects, work items, task lists, and hour budgets. | Timers, timesheets, or authoritative time-entry rows. |
| **Billing** | Commercial value: billing projects, effective-dated bill/cost rates, time-billing snapshots, client approval packets, and invoice allocations. | The fact that work happened or raw time-entry truth. |
| **Invoice** | User-facing surfaces and same-origin BFF routes for logging, approving, and invoicing time. | Independent time or money state. |

## Invariants

- **Time stores no money:** Time entries carry worker, timestamps, duration minutes, work date, optional note, and opaque context links — never billable flags, rates, customers, or invoice IDs. Strict request validation rejects commercial fields and caller-supplied actor IDs.
- **One running timer per worker:** A running timer is an entry with no end timestamp, enforced by a database uniqueness constraint. Timers do not pause into segments; stopping ends the entry, discarding deletes it, and resuming starts a fresh entry with the same context. Start, stop, and switch run atomically on the server clock.
- **Timesheets own internal approval state:** An entry's approval status mirrors its owning timesheet (`draft`, `submitted`, `approved`, or `rejected`). Submitted and approved timesheets lock their entries against edits and deletion. Approvers cannot approve their own timesheet or decide a sheet twice.
- **Internal approval and customer approval are distinct:** Internal timesheet sign-off lives in Time. Customer (client) approval packets live in Billing as a disclosure-safe projection of dates, projects, tasks, and hours (with entry notes included only when the packet enables note sharing) and contain no rates or amounts.
- **Integer minor-unit pricing:** Billing computes hourly totals as `minutes * rate / 60` with single half-up rounding and daily totals in half-day units. Unpriced work resolves to `null`, never to zero, and bill and cost rates stay independent.
- **Attested invoice-from-time:** Before invoicing time, the host BFF re-reads every entry from Time to verify internal approval, and Billing rejects unapproved or pending client-approval rows regardless of caller claims.
- **Allocated time is immutable:** Upserting a time-billing snapshot in Billing is idempotent by time entry ID and rejected once an invoice allocation exists, preventing edits from rewriting billed history.

## Relationships

### Rate resolution precedence

Billing supports effective-dated `BILL` and `COST` rates in `HOUR` or `DAY` units and rejects overlapping date windows for the same scope. When pricing a time entry, Billing picks the most specific active rate:

1. Member + task rate.
2. Task rate.
3. Member rate.
4. Project default rate.

Within the same specificity tier, the rate with the latest effective-from date wins.

### Surfaces and persistent timer

876 Invoice exposes the time workspace under **Time Tracking** with views for timesheets (list, calendar, weekly), internal approvals, billing projects (overview, timesheet, invoices, activity), and client approvals. A persistent sidebar footer timer hydrates from the Time service and hides automatically when the time module is disabled or the user lacks logging permission.

## Examples

### From logged work to customer invoice

1. A team member starts a timer or logs a manual entry in Time linked to an opaque project or task context.
2. At period end, the worker submits their internal timesheet (`draft` to `submitted`), locking the linked entries.
3. A manager approves the timesheet (`submitted` to `approved`) in Time.
4. Billing snapshots the approved entries into time billings; if the billing project requires customer sign-off, staff assemble a client approval packet and record the customer's decision.
5. Staff generate an invoice from approved unbilled time; Billing creates the invoice lines and time allocations in one transaction.

{% callout type="note" title="Limitations" %}
Customer approval packets do not have a self-service customer portal (staff record customer decisions on the disclosure-safe packet), and expense pass-through on time invoices stays disabled until Expenses defines a project-period selection contract.
{% /callout %}

{% under-the-hood title="Under the hood" targetEntity="service:apps/time-api" %}
`apps/time-api` runs an Express API mounted at `/v1/organizations/:organizationId` backed by its own PostgreSQL schema (`time_entries`, `time_timesheets`, `time_timesheet_events`, `time_preferences`) and authenticates via Core session verification or Core-issued scoped service tokens (`time.service.use` / `time.platform.manage`). Commercial pricing and client approvals live in `apps/billing-api/src/modules/projects/`.

{% source path="apps/time-api/src/application.ts" symbol="createApp" role="owner" /%}
{% source path="apps/time-api/src/http/auth.ts" symbol="requireTime" role="enforcer" /%}
{% source path="apps/billing-api/src/modules/projects/projects.pricing.ts" role="owner" /%}
{% source path="apps/billing-api/src/modules/projects/client-approvals.service.ts" role="owner" /%}
{% /under-the-hood %}
