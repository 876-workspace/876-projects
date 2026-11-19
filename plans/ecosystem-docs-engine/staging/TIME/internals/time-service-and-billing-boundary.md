---
title: 876 Time data models, authentication, and Billing boundary
summary: Persistence schema, timesheet state machine, scoped and session authentication in the Time service, and commercial project models in Billing.
layer: internals
kind: architecture
sources:
  - apps/time-api/prisma/schema/time.prisma
  - packages/time/src/types.ts
  - apps/time-api/src/application.ts
  - apps/time-api/src/http/auth.ts
  - apps/time-api/src/http/scoped-auth.ts
  - apps/time-api/src/modules/time/time.routes.ts
  - apps/time-api/.env.example
  - apps/time-api/vercel.json
  - packages/core/src/access/catalogs.ts
  - apps/billing-api/prisma/schema/billing-project.prisma
  - apps/billing-api/prisma/schema/client-approval.prisma
  - apps/billing-api/src/modules/projects/client-approvals.service.ts
replaces:
  - /root/projects/876/docs/time-tracking.md
---

# 876 Time data models, authentication, and Billing boundary

`apps/time-api` is an Express service with its own PostgreSQL database that stores organization-scoped work records by opaque `organizationId` without any tenant mirror or monetary fields. Commercial containers, rates, client approval packets, and invoice allocations live in `apps/billing-api/src/modules/projects/`.

## The TimeEntry entity

{% entity name="TimeEntry" entityKey="data-model:apps/time-api/TimeEntry" kind="data-model" owner="time-api" %}
Authoritative record that a worker performed work on a date or across a start/end window.

{% attribute name="id" type="string" required=true %}
Entry identifier.
{% /attribute %}

{% attribute name="organizationId" type="string" required=true %}
Opaque Core organization ID.
{% /attribute %}

{% attribute name="workerId" type="string" required=true %}
Opaque Core user ID of the worker.
{% /attribute %}

{% attribute name="workDate" type="string" required=true %}
ISO calendar date (`YYYY-MM-DD`); derived from `startedAt` in the organization's `TimePreferences.timeZone` when omitted.
{% /attribute %}

{% attribute name="startedAt" type="BigInt" nullable=true %}
Start epoch timestamp; set on timer-based entries.
{% /attribute %}

{% attribute name="endedAt" type="BigInt" nullable=true %}
End epoch timestamp; `NULL` indicates a running timer (unique per worker via partial index).
{% /attribute %}

{% attribute name="durationMinutes" type="Int" nullable=true %}
Duration in whole minutes after applying organization rounding preferences.
{% /attribute %}

{% attribute name="source" type="enum" required=true default="manual" %}
Entry origin (`manual`, `timer`, `weekly-timesheet`, `import`, `api`, or `integration`).
{% /attribute %}

{% attribute name="approvalStatus" type="string" required=true default="draft" %}
Locked mirror of the owning `TimeTimesheet.status`, written only by timesheet transitions.
{% /attribute %}

{% attribute name="contextService" type="string" nullable=true secondary=true %}
Opaque upstream service key (for example `projects` or `billing`).
{% /attribute %}

{% attribute name="contextResource" type="string" nullable=true secondary=true %}
Opaque resource kind within `contextService`.
{% /attribute %}

{% attribute name="contextId" type="string" nullable=true secondary=true %}
Opaque resource identifier; no cross-database foreign keys exist.
{% /attribute %}

{% attribute name="parentContextResource" type="string" nullable=true secondary=true %}
Optional parent resource kind (such as project).
{% /attribute %}

{% attribute name="parentContextId" type="string" nullable=true secondary=true %}
Optional parent resource identifier.
{% /attribute %}

{% source path="apps/time-api/prisma/schema/time.prisma" symbol="TimeEntry" role="owner" /%}
{% /entity %}

## Additional Time tables

| Table | Purpose | Key invariants |
| --- | --- | --- |
| `time_timesheets` | Per-worker period container (`periodStart`, `periodEnd`, `status`, `submittedAt`, `decidedAt`, `decidedBy`, `rejectionReason`). | Conditional status updates prevent concurrent double-decisions; approvers cannot self-approve. |
| `time_timesheet_events` | Append-only audit trail (`actorUserId`, `fromStatus`, `toStatus`, `note`, `createdAt`). | Cascades on timesheet deletion. |
| `time_preferences` | Per-organization settings (`timeZone` default `America/Jamaica`, `weekStartsOn` default `1`, `roundingIncrementMinutes` default `0`, `approvalRequired` default `true`, `allowTimers` default `true`, `maxMinutesPerDay` default `1440`). | Absent row means defaults; saving all-defaults removes the row. |

## Internal timesheet lifecycle

{% state-machine entity="TimeTimesheet" initial="draft" title="Internal timesheet approval lifecycle" %}
{% state id="draft" label="Draft" %}Entries remain editable and deletable.{% /state %}
{% state id="submitted" label="Submitted" %}Entries are locked against edit and delete.{% /state %}
{% state id="approved" label="Approved" terminal=true %}Entries are permanently locked and eligible for Billing attestation.{% /state %}
{% state id="rejected" label="Rejected" %}Returned to worker with rejectionReason for correction and resubmission.{% /state %}
{% transition from="draft" to="submitted" event="Submit" sideEffects="Locks linked TimeEntry rows and mirrors approvalStatus=submitted" /%}
{% transition from="submitted" to="draft" event="Recall" sideEffects="Unlocks linked TimeEntry rows back to draft" /%}
{% transition from="submitted" to="approved" event="Approve" condition="Actor is not workerId and holds time.approve" sideEffects="Mirrors approvalStatus=approved" /%}
{% transition from="submitted" to="rejected" event="Reject" condition="Actor is not workerId and holds time.approve" sideEffects="Records rejectionReason and mirrors approvalStatus=rejected" /%}
{% transition from="rejected" to="submitted" event="Resubmit" sideEffects="Re-locks entries for approval" /%}
{% transition from="approved" to="draft" event="Edit or recall" allowed=false %}Approved timesheets cannot be reopened or edited.{% /transition %}
{% /state-machine %}

## Authentication and permission planes

`apps/time-api` mounts `GET /health` and `/v1/organizations/:organizationId/*` (entries, timers, timesheets, summaries, preferences). Every authenticated request uses exactly one plane (`requireTime` rejects mixed credentials):

| Principal | Headers | Verification & permissions |
| --- | --- | --- |
| **Session** | `x-876-api-key` + `Authorization: Bearer <token>` | Calls Core `/apps/current`, `/organizations/:org/apps/:appId/members/me`, and `/organizations/:org/members/me` (5s timeout). Requires active, assigned, entitled membership. Maps org role to `876-time` catalog permissions (`super-admin` / `admin` -> `time.view`, `time.log`, `time.view-team`, `time.approve`, `time.manage`; `staff` -> `time.view`, `time.log`). |
| **Service** | `x-876-service-token` (or app API key without Bearer) + `x-actor-user-id` | Verified against Core JWKS (`API_URL`) for scope `time.service.use`; grants `time.manage`. |
| **Operator** | `x-876-service-token` (or app API key without Bearer) + `x-actor-user-id` | Verified against Core JWKS (`API_URL`) for scope `time.platform.manage`; grants `time.manage`. |

## Billing commercial models

In `apps/billing-api/src/modules/projects/`:

- `BillingProject` (`billing_projects`): links `customerId`, `billingBasis` (`NON_BILLABLE | FIXED | HOURLY | DAILY`), `rateSource` (`PROJECT | TASK | STAFF`), `currency`, `fixedFeeMinor`, `hoursPerDayMinutes` (default `480`), optional `projectsProjectId`, and `requiresCustomerApproval`.
- `BillingClientApproval` (`billing_client_approvals`) + `BillingClientApprovalItem`: staff-assembled packets (`DRAFT -> SUBMITTED -> APPROVED | REJECTED`, with `SUBMITTED -> DRAFT` recall and `REJECTED -> SUBMITTED` resubmission). Submitting flips linked `billing_time_billings.customerApprovalStatus` to `PENDING`, recalling resets them to `NOT_REQUIRED`, and deciding flips them to `APPROVED` or `REJECTED`. Carries `shareNotes` (default `false`) and zero monetary columns.
- `BillingTimeBilling`: idempotent snapshot by `timeEntryId`; invoice-from-time rejects `PENDING`/`REJECTED` client approval and unapproved internal rows (`billing/time-not-approved`). Historical imports from Projects carry zero-amount allocations with no rate source ("billed, amount unknown").

## Deployment and environment

`apps/time-api` has `vercel.json` wired to `scripts/vercel-ignore-build.mjs @876/time-api` and expects `TIME_DATABASE_URL`, `TIME_DIRECT_DATABASE_URL`, `API_URL`, `PORT` (default `4030`), `LOG_LEVEL`, `ENVIRONMENT`, and `DELETION_MODE` (`soft`). `PROJECTS_DATABASE_URL` is optional and used only for one-off Projects backfill.

## Used by

{% used-by targets=["concept:TIME/time-tracking-and-approvals"] %}
- 876 Invoice time-tracking pages and persistent sidebar timer (`apps/invoice`, `packages/ui/src/time`, `packages/time`).
- Billing project rates, time billings, client approval packets, and invoice-from-time workflows (`apps/billing-api/src/modules/projects`).
{% /used-by %}

## Implementation and decisions

{% source path="apps/time-api/prisma/schema/time.prisma" role="owner" /%}
{% source path="apps/time-api/src/http/auth.ts" symbol="requireTime" role="enforcer" /%}
{% source path="apps/time-api/src/modules/time/time.routes.ts" symbol="createTimeRouter" role="owner" /%}
{% source path="packages/core/src/access/catalogs.ts" symbol="timePermissionCatalog" role="owner" /%}
{% source path="apps/billing-api/prisma/schema/billing-project.prisma" symbol="BillingProject" role="owner" /%}
{% source path="apps/billing-api/prisma/schema/client-approval.prisma" symbol="BillingClientApproval" role="owner" /%}
{% decision id="ADR-028" summary="Separate Time truth, Projects structure, and Billing commercial pricing across isolated databases" status="accepted" /%}
