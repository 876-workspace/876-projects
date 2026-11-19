---
title: Payment reminders
summary: Configure automated invoice reminder policies, per-invoice stop/resume/pause controls, manual reminders, and automatic payment receipt emails.
layer: guides
kind: feature
sources:
  - apps/billing-api/src/modules/reminders/reminders.routes.ts
  - apps/billing-api/src/modules/reminders/reminders.service.ts
  - apps/billing-api/src/modules/reminders/reminder-schedule.ts
  - packages/invoice/src/session/resources/reminders.ts
replaces:
  - /root/projects/876/apps/docs/src/pages/guides/payment-reminders.md
---

# Payment reminders

Payment reminders are scheduled and decided by 876 Billing, while 876 Communications delivers the actual email. Only finalized invoices with a positive balance due (open, sent, partially paid, or overdue) are eligible, and sending a reminder never changes the invoice's status.

## In plain words

Organizations define a single reminder policy with up to five timed rules before or after an invoice due date, choose whether payment receipts send automatically when payments are recorded, and override automated reminders per invoice (stop, resume, or pause until a date) or send a manual reminder at any time.

## How to use it

1. Open **Settings > Reminders** in 876 Invoice (or read and replace the policy through the reminders session resource).
2. Enable reminders, set `sendPaymentReceiptAutomatically` if desired, and add up to five rules.
3. For each rule, set:
   - `name`: Display name for the rule.
   - `offsetDays`: Integer offset from `-30` (30 days before due date) to `90` (90 days after due date).
   - `templateId`: Optional email template ID (must belong to the `payment-reminder` category).
   - `includeCc`: Whether to include the organization's default CC addresses.
   - `active`: Whether the rule is active.
4. Preview the scheduled reminder dates for any due date before saving.
5. On an individual invoice, inspect reminder state or stop, resume, or pause automatic reminders until a specific `YYYY-MM-DD` date (clearing the date removes the pause).
6. To send an ad-hoc reminder outside the schedule, prepare and send a manual reminder email with an `Idempotency-Key` header.

## How it works

### Daily sweep and job deduplication

During the daily Billing sweep, Billing enqueues an `invoice.reminder` job per eligible invoice and matching rule with the deduplication key `invoice-reminder:<invoiceId>:<policyRevision>:<offset>`, preventing repeated sweeps from sending duplicates for the same rule.

When the job executes, Billing re-checks the invoice and active policy:

- Skips sending if the invoice has since been paid, reminders are stopped or paused, or `policyRevision` has changed.
- Renders the rule's template — or the `payment-reminder` category default (automatically selecting the overdue default when `daysOverdue > 0` and no rule or explicit template was specified).
- Includes default CC recipients only when `includeCc` is enabled.
- Submits to Communications with idempotency key `billing-job:<jobId>`.

### Automatic payment receipts

When `sendPaymentReceiptAutomatically` is enabled on the policy, recording a payment enqueues a `payment.receipt-email` job in the same database transaction, deduplicated by `payment-receipt:<paymentId>`.

## Rules

- Only finalized invoices with a positive balance due (open, sent, partially paid, or overdue) qualify for reminders; draft, paid, void, and uncollectible invoices are excluded.
- Sending an automatic or manual reminder never changes the invoice status.
- Each policy update increments `policyRevision`, cancelling queued reminders from superseded schedules when jobs re-check the policy at execution time.
- Reminders and automatic payment receipts obey the organization's active sender identity rules and Communications sending safety gates.

## When it fails

| Failure category | Examples | Job behavior |
| --- | --- | --- |
| **Permanent configuration error** | `billing/email-reply-to-required`, `billing/email-sender-name-not-allowed`, `billing/email-sender-required`, `billing/email-recipient-required`, `billing/email-template-unavailable` | Parks the job until the configuration is fixed. |
| **Transient block or outage** | `billing/email-daily-limit-reached`, `billing/email-sending-paused`, `billing/email-unavailable` | Retries automatically on the job schedule. |

## Limits

- **Maximum reminder rules per policy:** 5 rules (`billing/reminder-rules-limit` if exceeded).
- **Allowed due-date offset window:** `-30` to `90` days relative to the invoice due date.
- **Template category restriction:** Choosing a template outside `payment-reminder` returns `billing/reminder-template-invalid`.

{% under-the-hood title="Under the hood" targetEntity="service:apps/billing-api" %}
Reminder policy storage, schedule evaluation, per-invoice overrides (`stop`, `resume`, `pauseUntil`), and manual reminder composition live in `apps/billing-api/src/modules/reminders/` and are called by 876 Invoice via `packages/invoice/src/session/resources/reminders.ts`.

{% source path="apps/billing-api/src/modules/reminders/reminders.routes.ts" role="owner" /%}
{% source path="apps/billing-api/src/modules/reminders/reminders.service.ts" role="owner" /%}
{% source path="apps/billing-api/src/modules/reminders/reminder-schedule.ts" role="owner" /%}
{% source path="packages/invoice/src/session/resources/reminders.ts" role="caller" /%}
{% decision id="D11" plan="communications-documents" summary="Billing owns reminder schedules (max 5 rules) and payment receipt jobs, deduped per policy revision and payment" status="accepted" /%}
{% /under-the-hood %}
