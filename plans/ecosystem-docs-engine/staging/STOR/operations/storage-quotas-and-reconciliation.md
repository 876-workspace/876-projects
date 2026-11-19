---
title: Storage quotas, usage drift, and document retention runbook
summary: Operational guide to quota counters, admission reservations, structured log events, usage recompute, bucket reconciliation, and quota-exempt issued documents.
layer: operations
kind: runbook
sources:
  - apps/storage-api/core/config.py
  - apps/storage-api/core/security.py
  - apps/storage-api/core/observability.py
  - apps/storage-api/domains/files/router.py
  - apps/storage-api/domains/quotas/router.py
  - apps/storage-api/domains/usage/router.py
  - apps/storage-api/domains/uploads/routes.py
  - apps/storage-api/domains/maintenance/router.py
  - apps/storage-api/domains/reconciliation/router.py
  - apps/storage-api/scripts/reconcile_objects.py
replaces:
  - /root/projects/876/docs/storage-quotas.md
---

# Storage quotas, usage drift, and document retention runbook

**Owner:** 876 Storage (`apps/storage-api`, `@876/storage`)

Storage tracks active usage and in-flight upload reservations per quota subject (`organization` or `user`), enforces limits at upload admission time, and exempts legally retained issued financial documents from discretionary quota caps.

## Trigger and deployment

Quota enforcement runs inline on every upload session admission and completion inside `apps/storage-api`. Scheduled reclamation, reservation release, drift repair, and queued bucket reconciliations execute through `POST /internal/storage-sweep` (batch limit `100` rows per stage, authenticated strictly with scoped service token `storage.jobs.run`).

## Health and dependencies

### Quota counters and reservation semantics

Every subject has one `storage_usage` row:

| Column | Counts | When it moves |
| --- | --- | --- |
| `bytes_used` | Sum of `size_bytes` for `ready`, non-deleted, non-exempt files owned by the subject. | `+N` on verified upload completion; `-N` on soft or hard delete. |
| `bytes_reserved` | Sum of `declared_size_bytes` for open, non-exempt upload sessions not yet released. | `+N` when an upload URL is signed (under `SELECT ... FOR UPDATE`); `-N` on completion or failure. |
| `files_count` | Count of `ready`, non-deleted, non-exempt files owned by the subject. | `+1` on verified completion; `-1` on soft or hard delete. |

Effective usage at admission is `bytes_used + bytes_reserved`. Locking declared bytes into `bytes_reserved` before returning a signed upload URL prevents concurrent uploads from overflowing a quota pool when the object store cannot enforce size at the edge.

### Owner vs uploader and pooled member caps

| Column | Meaning | Counts against quota? |
| --- | --- | --- |
| `owner_type` / `owner_id` | Quota-bearing entity (`organization` or `user`). | Yes |
| `created_by` | Acting user who triggered the upload. | No — attribution only |

- **Organization-owned files** (such as an organization logo) draw only from the organization pool, never from the uploader's personal cap.
- **User-owned files inside an organization** (`quota_org_id` set) count against both the member's cap (when `default_user_limit_bytes` materializes one) and the organization pool; the smaller headroom governs admission.
- `limit_bytes = NULL` means unlimited for that subject. Setting `status = 'suspended'` blocks new discretionary uploads (`403 storage/quota-suspended`) while keeping reads and deletes working.

### Issued documents (quota-exempt route)

The server-declared `billing.issuedDocument` route (`purpose = 'issued-document'`) archives issued financial PDFs outside discretionary quotas:

| Attribute | Enforced value |
| --- | --- |
| Owner / category / audience | `organization` / `attachment` / `organization` |
| Content type & ceiling | `application/pdf`, max 20 MiB (`20 * 1024 * 1024` bytes) |
| Key template | `issued-documents/organizations/{owner_id}/{file_id}/{version_id}` |
| Allowed uploader app | `876-billing` only (`403 storage/uploader-not-allowed` otherwise) |
| Quota behavior | `quota_exempt = true` — bypasses admission, `storage/quota-suspended`, reservations, and `storage_usage` counters. |
| Retention | `retention_days = 2557` (`retention_policy = 'issued_document'`); `retain_until` blocks all per-file deletes (`409 storage/file-retained`), including `DELETE /v1/files/{id}?purge=true` with `storage.jobs.run`, until `retain_until` elapses. (`purge=true` with `storage.platform.manage` + `storage.jobs.run` lifts only `engagement_lifetime` holds.) |

## Roll back and recovery

### Repairing drifted usage counters

{% steps variant="numbered" %}
{% step title="Inspect quota and usage totals" scope="operator" %}
Call `GET /v1/quotas/{subject_type}/{subject_id}` (with `x-876-service-token` holding `storage.platform.manage`) and compare `bytes_used + bytes_reserved` against actual non-exempt `ready` rows in `storage_files`.
{% /step %}
{% step title="Recompute a single subject or batch" scope="operator" %}
Invoke `POST /v1/admin/usage/recompute` with `storage.platform.manage` + `storage.operator.run` (or `storage.jobs.run`). Recompute acquires a row lock and recalculates `bytes_used`, `bytes_reserved`, and `files_count` directly from non-exempt `storage_files` and open `storage_upload_sessions`.

{% code language="bash" title="Recompute one organization or a batch" %}
```bash
# Single subject
curl -X POST https://<storage-host>/v1/admin/usage/recompute \
  -H "x-876-service-token: <YOUR_SERVICE_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"subject_type": "organization", "subject_id": "org_abc123"}'

# Batch of least-recently-recomputed subjects
curl -X POST https://<storage-host>/v1/admin/usage/recompute \
  -H "x-876-service-token: <YOUR_SERVICE_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"all": true, "limit": 50}'
```
{% /code %}
{% /step %}
{% step title="Trigger full maintenance sweep if drift is widespread" scope="operator" %}
Call `POST /internal/storage-sweep` with a scoped service token holding `storage.jobs.run`. The sweep reclaims soft-deleted/abandoned objects, releases expired upload reservations first, repairs usage drift, and processes queued bucket reconciliations.
{% /step %}
{% step title="Run read-only bucket reconciliation" scope="operator" %}
Trigger `POST /v1/admin/reconciliation` (and inspect `GET /v1/admin/reconciliation/latest`) or run `python -m scripts.reconcile_objects --dry-run` in `apps/storage-api` to compare physical bucket objects against `storage_files` (`physical_bytes` vs `logical_bytes`, `drift_bytes`, `orphan_objects`, `missing_objects`). Reconciliation writes a `storage_reconciliation_reports` row only and never deletes objects.
{% /step %}
{% /steps %}

### Updating quotas via Storage admin API

`POST /v1/admin/quotas/ensure` (requires `storage.platform.manage` + `storage.operator.run` or `storage.jobs.run`) performs a version-guarded idempotent upsert into `storage_quotas`.

{% callout type="caution" title="Core entitlement outbox status" %}
Storage implements `POST /v1/admin/quotas/ensure`, `GET /v1/admin/quotas`, and `GET /v1/quotas/{subject_type}/{subject_id}`, while the TypeScript Express Core API (`apps/api`) does not implement `organization_storage_settings`, `storage_entitlement_outbox`, or an entitlement reconciliation script. Until Core adds an entitlement producer, subjects without an ensured quota row fall back to `STORAGE_DEFAULT_ORG_LIMIT_BYTES`.
{% /callout %}

## Limits and alerts

- **Default fallback organization quota:** `STORAGE_DEFAULT_ORG_LIMIT_BYTES` defaults to `5368709120` bytes (5 GiB).
- **Near-limit alert band:** `STORAGE_NEAR_LIMIT_PERCENT` defaults to `80` (`0..100`) and classifies subjects into `ok`, `near_limit`, or `over_limit` on `GET /v1/admin/quotas` and `GET /v1/admin/usage`.
- **Sweep batch size:** `SWEEP_LIMIT = 100` items per stage in `POST /internal/storage-sweep`.

## Known failures

All structured quota events flow through `core/observability.py:log_storage_event`:

| Symptom / Log event | Cause | Mitigation |
| --- | --- | --- |
| `storage.quota_rejected` (warning) | Subject lacked headroom (`bytes_used + bytes_reserved + requested > limit_bytes`). | Verify the subject's limit on `GET /v1/quotas/{type}/{id}`; clean up unused files or ensure an updated quota row. |
| `storage.quota.missing_entitlement` (warning) | No `storage_quotas` row existed at admission, so Storage inserted a default row with `STORAGE_DEFAULT_ORG_LIMIT_BYTES`. | Ensure the subject's quota via `POST /v1/admin/quotas/ensure` once the intended plan limit is known. |
| `storage.usage.underflow` (warning) | A decrement would have gone below zero and was clamped via `GREATEST(..., 0)`. | Indicates a duplicate release bypassed `reservation_released_at` / `quota_released_at`; inspect the logged session/file ID and run `POST /v1/admin/usage/recompute`. |
| `storage.usage.drift_repaired` with non-zero `delta_bytes` (warning) | Recompute corrected divergence between cached counters and ground truth. | Treat non-zero production deltas as a release-path bug; capture `delta_bytes` and audit recent upload/delete paths for that subject. |

## Settings and sources

| Variable | Default | Purpose |
| --- | --- | --- |
| `STORAGE_DEFAULT_ORG_LIMIT_BYTES` | `5368709120` | Fallback organization quota in bytes when no quota row exists. |
| `STORAGE_NEAR_LIMIT_PERCENT` | `80` | Utilization percentage threshold for `near_limit` classification. |
| `API_URL` | — | Core API URL used to verify `x-876-service-token` JWKS scopes. |

{% source path="apps/storage-api/core/config.py" symbol="Settings" role="owner" /%}
{% source path="apps/storage-api/core/security.py" symbol="require_platform_manage" role="enforcer" /%}
{% source path="apps/storage-api/domains/quotas/router.py" symbol="ensure_quota" role="owner" /%}
{% source path="apps/storage-api/domains/usage/router.py" symbol="recompute_usage" role="owner" /%}
{% source path="apps/storage-api/domains/uploads/routes.py" symbol="UPLOAD_ROUTES" role="owner" /%}
{% source path="apps/storage-api/domains/maintenance/router.py" symbol="run_storage_sweep" role="owner" /%}
{% source path="apps/storage-api/scripts/reconcile_objects.py" role="owner" /%}
