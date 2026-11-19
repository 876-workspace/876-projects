---
title: Billing operations, job dispatcher, and cron runbook
summary: Operating Billing's in-process job dispatcher, Vercel cron schedules, scheduled invoice sends, seven background job types, CLI commands, and runtime kill switches.
layer: operations
kind: runbook
sources:
  - apps/billing-api/vercel.json
  - apps/billing-api/.env.example
  - apps/billing-api/package.json
  - apps/billing-api/src/modules/billing-jobs/billing-job-dispatch.service.ts
  - apps/billing-api/src/modules/billing-jobs/billing-jobs.routes.ts
  - apps/billing-api/src/modules/billing-jobs/handlers/index.ts
  - apps/billing-api/src/modules/billing-jobs/retry-policy.ts
replaces:
  - /root/projects/876/docs/billing-operations.md
---

# Billing operations, job dispatcher, and cron runbook

**Owner:** 876 Billing (`apps/billing-api`, Console Billing administration)

876 Billing stores all future work in PostgreSQL (`billing_jobs`, `billing_invoice_send_schedules`, `nextBillingAt`, `nextRunAt`), wakes up via Vercel Cron (or a local systemd user timer in development), and executes due jobs in-process inside `apps/billing-api`. Every job re-reads canonical financial state and re-checks eligibility before acting.

## Trigger and deployment

### Cron and dispatch schedules

| Environment | Trigger | Typical latency | `BILLING_DISPATCH_INTERVAL_SECONDS` |
| --- | --- | --- | --- |
| **Production (Vercel Hobby)** | `0 6 * * *` -> `GET /internal/billing-sweep/cron` | ~1 day | `86400` |
| **Production (Vercel Pro)** | Adds `*/1 * * * *` -> `GET /internal/billing-jobs/dispatch/cron` | ~1 minute | `60` |
| **Development (local Linux host)** | Systemd user timer (`scripts/dev/billing-dispatch-timer/`) every minute | ~1 minute | `60` |

Billing returns `dispatchIntervalSeconds` on every scheduled-send response so 876 Invoice accurately communicates delivery timing.

### Internal dispatcher and cron routes (`/internal/*`)

| Route | Credential | Purpose |
| --- | --- | --- |
| `GET /internal/billing-sweep/cron` | `Authorization: Bearer <CRON_SECRET>` | Daily pass: runs sweep, dispatches due jobs with remaining time budget, publishes activity. |
| `GET /internal/billing-jobs/dispatch/cron` | `Authorization: Bearer <CRON_SECRET>` | Dispatch only (per-minute Pro cron and dev timer). |
| `POST /internal/billing-jobs/dispatch` | Scoped key or token with `billing.jobs.run` | Manual dispatch (`{ maxJobs?, timeBudgetMs? }`; `timeBudgetMs` can shorten, never extend, `BILLING_DISPATCH_TIME_BUDGET_MS`). |
| `POST /internal/billing-jobs/reconcile` | Scoped key or token with `billing.jobs.run` | Reconciliation dry-run or repair report. |

An unset `CRON_SECRET` disables cron routes (`503`); an invalid bearer returns `401`.

## Health and dependencies

### Job lifecycle and dispatcher leasing

`billing_jobs` transitions `pending -> queued -> processing -> succeeded | skipped` (or `cancelled` by operator action). Transient failures return to `pending` with backoff (`30s`, `2m`, `10m`, `30m`, `2h`, `6h`, `24h`); the 8th failure or any permanent error **parks** the job. Every execution records a `billing_job_attempts` row.

`runDispatch` (`billing-job-dispatch.service.ts`) loops until its time budget (`BILLING_DISPATCH_TIME_BUDGET_MS`, default `240000` ms), job cap, or due set runs out:
1. Claims up to 10 due jobs using `FOR UPDATE SKIP LOCKED` with a 900-second lease (`vercel-dispatch:<invocationId>`).
2. Runs each registered handler in-process (writing attempt row, backoff, or park state).
3. Releases unstarted claimed jobs back to `pending` if the time budget expires mid-batch.

Each run reports outcome counts (`succeeded`, `skipped`, `retried`, `parked`, `released`, `failed`), per-type counts, `stoppedBy` (`drained`, `time-budget`, `max-jobs`, `runtime-disabled`, `execution-disabled`), and `lagSeconds` (seconds since the oldest still-pending due job). Steadily rising `lagSeconds` indicates the dispatcher is behind or stopped.

### Registered job types (`src/modules/billing-jobs/handlers/index.ts`)

| Job type | Enqueued by | Behavior & deduplication |
| --- | --- | --- |
| `billing.sweep` | Scheduler | Sweeps due subscriptions, recurring invoices, lifecycle transitions, and overdue statuses. |
| `invoice.send` | Scheduled send; recurring `finalize-and-send` | Re-reads invoice (skipping paid/void/draft/written-off), composes and emails via Communications (`billing-job:<jobId>`). |
| `billing.reconcile` | Scheduler / operator | Reports drift and repairs stuck jobs/leases only. |
| `subscription.notify` | Subscription notification outbox | Sends lifecycle email (`subscription-notify:<notificationId>`); defers `daily-limit-reached` / `sending-paused` to next UTC day without consuming retries. |
| `invoice.reminder` | Reminder sweep | Sends payment reminder (`invoice-reminder:<invoiceId>:<policyRevision>:<offset>`). |
| `payment.receipt-email` | Payment transaction | Sends payment receipt once (`payment-receipt:<paymentId>`). |
| `document.archive` | Non-test document delivery (`sent`/`submission-unknown`, non-statement) or share-link creation | Archives issued PDF via Storage `billing.issuedDocument` (`document-archive:<snapshotId>`). |

Permanent sender-identity errors (`billing/email-reply-to-required`, `billing/email-sender-name-not-allowed`) park mail jobs rather than retrying.

### Scheduled invoice sends

`POST / GET / DELETE /api/v1/invoices/:invoiceId/scheduled-send` accepts `{ sendAt, timezone }` (Unix seconds + IANA zone). Rescheduling bumps the schedule revision and cancels the previous job; obsolete revisions skip themselves automatically. Recurring profiles set to `finalize-and-send` enqueue an immediate schedule and `invoice.send` job in the generation transaction while sending runs asynchronously in the dispatcher.

## Roll back and recovery

### Console and CLI operations

- **Console (`console:billing`):** Inspect jobs by status, view attempts and leases, **Retry**, **Cancel**, or **Reschedule** (every action logs an audit event), or run **Reconcile** / **Repair**.
- **CLI (from `apps/billing-api`):**

{% code language="bash" title="Billing job management CLI" %}
```bash
pnpm billing:jobs:list
pnpm billing:jobs:retry <jobId>
pnpm billing:jobs:cancel <jobId>
pnpm billing:reconcile            # dry run
pnpm billing:reconcile --apply    # requires BILLING_RECONCILIATION_REPAIR_ENABLED=true
```
{% /code %}

- **Manual HTTP dispatch:**

{% code language="bash" title="Trigger Billing job dispatcher manually" %}
```bash
curl -X POST "$BILLING_API_URL/internal/billing-jobs/dispatch" \
  -H "x-876-service-token: <YOUR_BILLING_JOBS_TOKEN>" \
  -H "content-type: application/json" \
  -d '{"maxJobs": 50}'
```
{% /code %}

### Safe activation order

{% steps variant="numbered" %}
{% step title="Enable runtime and execution first" scope="operator" %}
Set `BILLING_RUNTIME_ENABLED=true` and `BILLING_JOB_EXECUTION_ENABLED=true`, then observe a dispatch report (`lagSeconds`, `failed`, `parked`).
{% /step %}
{% step title="Enable scheduled invoice sends" scope="operator" %}
Set `BILLING_SCHEDULED_EMAIL_ENABLED=true` and verify one controlled scheduled invoice email end to end.
{% /step %}
{% step title="Upgrade Vercel cron when moving to Pro" scope="operator" expanded=false %}
Add `{ "path": "/internal/billing-jobs/dispatch/cron", "schedule": "*/1 * * * *" }` alongside `/internal/billing-sweep/cron` in `apps/billing-api/vercel.json`, set `BILLING_DISPATCH_INTERVAL_SECONDS=60`, and redeploy.
{% /step %}
{% /steps %}

## Limits and alerts

- **Default-off kill switches:** All four automation switches default to `false`. Enabling `BILLING_RUNTIME_ENABLED` while `BILLING_JOB_EXECUTION_ENABLED=false` claims nothing (`stoppedBy: "execution-disabled"`) to avoid holding idle leases. The daily sweep runs independently of these switches.
- **Single-writer freeze:** Setting `BILLING_WRITER=none` freezes mutations; default is `express`.

## Known failures

| Symptom | Cause | Mitigation |
| --- | --- | --- |
| `stoppedBy: "runtime-disabled"` or `"execution-disabled"` | One or both runtime/execution kill switches are `false`. | Set `BILLING_RUNTIME_ENABLED=true` and `BILLING_JOB_EXECUTION_ENABLED=true`. |
| Cron endpoint returns `503` | `CRON_SECRET` is unset on `apps/billing-api`. | Configure `CRON_SECRET` in Vercel environment variables. |
| Mail job parked with `billing/email-reply-to-required` or `sender-name-not-allowed` | Organization lacks verified support/owner Reply-To or sender name failed rules. | Fix organization support email or approve sender name in Console, then **Retry** the parked job. |
| Growing `lagSeconds` | Dispatcher cron is not running or jobs exceed single-run budget. | Trigger manual dispatch, inspect `parked`/`failed` jobs, and consider Pro per-minute cron. |

## Settings and sources

| Variable | Default | Secret | Purpose |
| --- | --- | --- | --- |
| `BILLING_RUNTIME_ENABLED` | `false` | No | Allows dispatcher to claim due jobs. |
| `BILLING_JOB_EXECUTION_ENABLED` | `false` | No | Allows claimed jobs to execute handlers. |
| `BILLING_SCHEDULED_EMAIL_ENABLED` | `false` | No | Allows scheduled invoice sends to be created and delivered. |
| `BILLING_RECONCILIATION_REPAIR_ENABLED` | `false` | No | Allows `reconcile --apply` to write repairs. |
| `BILLING_DISPATCH_TIME_BUDGET_MS` | `240000` | No | Max milliseconds per dispatcher invocation. |
| `BILLING_DISPATCH_INTERVAL_SECONDS` | `86400` | No | Advertised dispatch cadence (`86400` Hobby, `60` Pro). |
| `CRON_SECRET` | unset | Yes | Bearer secret authenticating Vercel Cron and dev timer (`<SECRET_VALUE>`). |
| `BILLING_WRITER` | `express` | No | Single-writer lease (`none` freezes writes). |

{% source path="apps/billing-api/vercel.json" role="owner" /%}
{% source path="apps/billing-api/.env.example" role="owner" /%}
{% source path="apps/billing-api/package.json" role="owner" /%}
{% source path="apps/billing-api/src/modules/billing-jobs/billing-job-dispatch.service.ts" symbol="runDispatch" role="owner" /%}
{% source path="apps/billing-api/src/modules/billing-jobs/handlers/index.ts" role="owner" /%}
{% source path="apps/billing-api/src/modules/billing-jobs/retry-policy.ts" role="owner" /%}
{% decision id="D08" plan="communications-documents" summary="Billing background jobs persist in Postgres and execute in-process via Vercel Cron dispatcher" status="accepted" /%}
