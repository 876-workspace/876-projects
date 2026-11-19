---
title: Storage provider, Cloudflare R2, and deployment runbook
summary: Provisioning object storage providers (UploadThing or Cloudflare R2), scoped service authentication, CORS, Alembic migrations, and cleanup scripts for 876 Storage.
layer: operations
kind: runbook
sources:
  - apps/storage-api/core/config.py
  - apps/storage-api/core/security.py
  - apps/storage-api/domains/files/router.py
  - apps/storage-api/main.py
  - apps/storage-api/providers/dependencies.py
  - apps/storage-api/providers/r2.py
  - apps/storage-api/providers/uploadthing.py
  - apps/storage-api/scripts/check_storage.py
  - apps/storage-api/scripts/cleanup_storage.py
  - apps/storage-api/scripts/migrate_r2_to_uploadthing.py
  - apps/storage-api/vercel.json
  - apps/storage-api/.env.example
replaces:
  - /root/projects/876/docs/storage.md
---

# Storage provider, Cloudflare R2, and deployment runbook

**Owner:** 876 Storage (`apps/storage-api`, `@876/storage`)

`apps/storage-api` is a Python FastAPI service deployed on Vercel that owns file metadata, upload sessions, presigned URLs, and object storage integration. It supports two pluggable object storage backends selected by `STORAGE_PROVIDER`: `uploadthing` (default) and `r2` (Cloudflare R2).

## Trigger and deployment

- **Hosting:** `apps/storage-api/vercel.json` builds the Python service using `uv pip install` and gates deploys with `scripts/vercel-ignore-build.mjs @876/storage-api`.
- **Database migrations:** Schema changes use Alembic and run in CI or operator shells via `pnpm --filter @876/storage-api db:migrate` — never inside request handlers.
- **Provider selection:** `providers/dependencies.py:get_provider` lazily initializes `UploadThingObjectStorageProvider` when `STORAGE_PROVIDER=uploadthing` or `R2ObjectStorageProvider` when `STORAGE_PROVIDER=r2`. Misconfiguration fails closed with `502 storage/provider-error` and logs only the missing variable names.

## Health and dependencies

### Authentication planes

`apps/storage-api` authenticates every caller via Core-issued scoped service tokens passed in `x-876-service-token` and verified against `API_URL` JWKS (static `STORAGE_INTERNAL_KEY` and `STORAGE_SCHEDULER_KEY` headers are removed):

| Endpoint group | Required scope(s) |
| --- | --- |
| `/v1/*` standard storage routes | `storage.platform.manage` |
| `/v1/admin/*` reads and `POST /v1/admin/metrics/query` | `storage.platform.manage` plus one of `storage.operator.read`, `storage.operator.run`, or `storage.jobs.run` |
| `/v1/admin/*` mutations and scans | `storage.platform.manage` plus `storage.operator.run` or `storage.jobs.run` |
| `POST /internal/storage-sweep` | `storage.jobs.run` |
| `DELETE /v1/files/{id}?purge=true` (`engagement_lifetime` retention bypass) | `storage.platform.manage` plus `storage.jobs.run` |

### Provider 1: UploadThing (`STORAGE_PROVIDER=uploadthing`, default)

Configure `UPLOADTHING_SECRET`, `UPLOADTHING_APP_ID`, `UPLOADTHING_REGION`, and `UPLOADTHING_PRIVATE_FILES`.

{% callout type="warning" title="UploadThing private ACL tier" %}
Free UploadThing apps reject the private ACL. Keep `UPLOADTHING_PRIVATE_FILES=false` only on non-paid dev tiers (where private-audience files rely on unguessable file keys) and set `UPLOADTHING_PRIVATE_FILES=true` once the UploadThing app is on a paid tier.
{% /callout %}

### Provider 2: Cloudflare R2 (`STORAGE_PROVIDER=r2`)

When running on R2, provision **two separate buckets per environment** (`development`, `staging`, `production`) so infrastructure enforces public vs private separation:

| Bucket | Holds | Public access & CORS |
| --- | --- | --- |
| `876-assets-<env>` | `audience: public` assets only (logos, public media). | Attach a custom domain (`assets.876.app` in production; `r2.dev` only in development) and configure an explicit `PUT` CORS policy. |
| `876-files-<env>` | All private and organization files. | **Never** attach a public domain, `r2.dev` URL, or browser CORS policy. Private files are read only via short-lived signed URLs. |

{% callout type="caution" title="Never set age-based R2 lifecycle deletion rules" %}
Do not configure automatic bucket expiration rules in R2. Object lifetime is owned by `storage_files` metadata (including 7-year `issued_document` retention); an age-based bucket rule would delete bytes out from under live metadata rows.
{% /callout %}

## Roll back and recovery

### Standing up Cloudflare R2 buckets and credentials

{% steps variant="numbered" %}
{% step title="Create both environment buckets" scope="operator" %}
Create the public assets bucket and private files bucket explicitly per environment:

{% code language="bash" title="Create R2 buckets" %}
```bash
npx wrangler r2 bucket create 876-assets-development
npx wrangler r2 bucket create 876-files-development
```
{% /code %}
{% /step %}
{% step title="Attach public domain to the assets bucket only" scope="operator" %}
In staging and production, attach a custom domain and set `R2_ASSETS_BASE_URL` to that origin. In development only, you may enable the managed dev URL:

{% code language="bash" title="Configure assets bucket public origin" %}
```bash
# Production / staging
npx wrangler r2 bucket domain add 876-assets-production --domain assets.876.app

# Development only (rate-limited; never use in staging or production)
npx wrangler r2 bucket dev-url enable 876-assets-development
```
{% /code %}
{% /step %}
{% step title="Apply explicit R2 CORS JSON to the assets bucket only" scope="operator" %}
Use the R2 API `rules` schema (not S3 `AllowedOrigins`) listing explicit app origins and exactly the signed headers (`content-type`, `content-length`):

{% code language="json" title="cors-assets.json" %}
```json
{
  "rules": [
    {
      "allowed": {
        "origins": ["http://localhost:3003", "http://127.0.0.1:3003"],
        "methods": ["PUT"],
        "headers": ["content-type", "content-length"]
      },
      "exposeHeaders": ["ETag"],
      "maxAgeSeconds": 3600
    }
  ]
}
```
{% /code %}

{% code language="bash" title="Apply R2 CORS policy" %}
```bash
npx wrangler r2 bucket cors set 876-assets-development --file cors-assets.json --force
```
{% /code %}
{% /step %}
{% step title="Create bucket-scoped R2 API credentials and store in Vercel" scope="operator" %}
In the Cloudflare dashboard (**R2 -> API -> Manage API tokens -> Create API token**), mint an Object Read & Write token scoped strictly to the two buckets for that environment. Store `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` in `apps/storage-api/.env` locally or Vercel Project Environment Variables for deployed environments — never share R2 credentials with any other service.
{% /step %}
{% step title="Verify provider round-trip and browser CORS" scope="operator" %}
Run the verification script inside `apps/storage-api` to test sign -> `PUT` -> `HEAD` -> read URL -> delete without any UI:

{% code language="bash" title="Verify storage provider end-to-end" %}
```bash
cd apps/storage-api
python -m scripts.check_storage
```
{% /code %}

Then perform one browser upload (such as an organization logo upload in 876 Invoice or Console) to confirm CORS preflight passes in a real browser.
{% /step %}
{% /steps %}

### Reclaiming soft-deleted and abandoned objects

Objects are never hard-deleted inline when a file is soft-deleted (`DELETION_MODE=soft`). Reclamation runs through `POST /internal/storage-sweep` (using database row locks that skip already-claimed work) or manually via `python -m scripts.cleanup_storage` (dry-run by default; pass `--apply` to delete).

To migrate existing R2 objects to UploadThing, use `python -m scripts.migrate_r2_to_uploadthing` inside `apps/storage-api`.

## Limits and alerts

- **Signed upload TTL:** `STORAGE_UPLOAD_TTL_SECONDS` defaults to `600` seconds (10 minutes).
- **Fail-closed credentials:** If `R2_ACCESS_KEY_ID` or `R2_SECRET_ACCESS_KEY` is missing under `STORAGE_PROVIDER=r2`, `R2ObjectStorageProvider` raises a `ValueError` at initialization and returns `502 storage/provider-error` rather than signing invalid URLs.

## Known failures

| Symptom | Cause | Mitigation |
| --- | --- | --- |
| Browser upload fails at `OPTIONS` preflight | Origin or header missing from R2 CORS `rules` on `876-assets-<env>`. | Add the exact app origin and ensure `headers` contains `content-type` and `content-length`. |
| Browser `PUT` returns `403 SignatureDoesNotMatch` | Browser sent a header that was not included in the presigned `PUT`. | Match browser upload headers strictly to the headers signed by the server. |
| `502 storage/provider-error` on upload open | Missing `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` or UploadThing credentials. | Check `provider_error_detail` in logs and set the missing Vercel/local env vars. |
| `401 storage/unauthorized` or `403 storage/insufficient-scope` | Missing/invalid `x-876-service-token`, wrong scope, or unreachable `API_URL`. | Confirm `API_URL` reaches Core JWKS and the caller minted the required scope (`storage.platform.manage`, `storage.operator.read`/`run`, or `storage.jobs.run`). |

## Settings and sources

| Variable | Required | Default | Secret | Purpose |
| --- | --- | --- | --- | --- |
| `STORAGE_DATABASE_URL` | Yes | — | Yes | PostgreSQL connection URL for file metadata and quotas. |
| `API_URL` | Yes | — | No | Core API URL for JWKS verification of `x-876-service-token`. |
| `STORAGE_PROVIDER` | No | `uploadthing` | No | Active backend: `uploadthing` or `r2`. |
| `UPLOADTHING_SECRET` | When `uploadthing` | — | Yes | UploadThing API secret (`<SECRET_VALUE>`). |
| `UPLOADTHING_APP_ID` | When `uploadthing` | — | No | UploadThing application identifier. |
| `UPLOADTHING_REGION` | When `uploadthing` | — | No | UploadThing region slug. |
| `UPLOADTHING_PRIVATE_FILES` | No | `false` | No | Enable UploadThing private ACL on paid tiers. |
| `R2_ACCOUNT_ID` | When `r2` | — | No | Cloudflare account ID. |
| `R2_ACCESS_KEY_ID` | When `r2` | — | Yes | Bucket-scoped R2 S3 access key ID (`<SECRET_VALUE>`). |
| `R2_SECRET_ACCESS_KEY` | When `r2` | — | Yes | Bucket-scoped R2 S3 secret key (`<SECRET_VALUE>`). |
| `R2_ENDPOINT` | When `r2` | — | No | `https://<account_id>.r2.cloudflarestorage.com`. |
| `R2_ASSETS_BUCKET` | When `r2` | — | No | Public assets bucket name (`876-assets-<env>`). |
| `R2_FILES_BUCKET` | When `r2` | — | No | Private files bucket name (`876-files-<env>`). |
| `R2_ASSETS_BASE_URL` | When `r2` | — | No | Public origin prepended to asset object keys. |
| `STORAGE_UPLOAD_TTL_SECONDS` | No | `600` | No | Expiry window for presigned upload sessions. |
| `DELETION_MODE` | No | `soft` | No | `soft` or `hard` deletion mode. |
| `CORS_ALLOWED_ORIGINS` | No | `""` | No | Comma-separated allowed CORS origins for the API itself. |
| `PORT` / `ENVIRONMENT` / `LOG_LEVEL` / `SENTRY_DSN` | No | `4005` / `production` / `info` / `""` | No | Runtime listener, logging, and telemetry configuration. |

{% source path="apps/storage-api/core/config.py" symbol="Settings" role="owner" /%}
{% source path="apps/storage-api/core/security.py" symbol="require_jobs_run" role="enforcer" /%}
{% source path="apps/storage-api/providers/dependencies.py" symbol="get_provider" role="owner" /%}
{% source path="apps/storage-api/providers/r2.py" symbol="R2ObjectStorageProvider" role="owner" /%}
{% source path="apps/storage-api/providers/uploadthing.py" symbol="UploadThingObjectStorageProvider" role="owner" /%}
{% source path="apps/storage-api/scripts/check_storage.py" role="test" /%}
{% source path="apps/storage-api/scripts/cleanup_storage.py" role="owner" /%}
{% source path="apps/storage-api/scripts/migrate_r2_to_uploadthing.py" role="owner" /%}
{% source path="apps/storage-api/vercel.json" role="owner" /%}
