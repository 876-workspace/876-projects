---
title: Self-hosted API providers configuration
summary: Configure Community local identity, OIDC sign-in, disk or S3-compatible storage, local flags, billing, work, and time providers in the Projects API.
layer: operations
kind: config
sources:
  - apps/api/src/configuration/providers.ts
  - apps/api/src/providers/identity/local.ts
  - apps/api/src/providers/identity/oidc.ts
  - apps/api/src/providers/storage/local.ts
  - apps/api/src/providers/storage/s3.ts
  - apps/api/.env.example
replaces:
  - /root/projects/876-projects/docs/development/self-hosting.md
---

# Self-hosted API providers configuration

The Projects API runs completely self-hosted using local identity, feature flags, disk or S3-compatible storage, draft billing, calendar work, and time tracking backed by separate `projects_local_*` tables in your PostgreSQL database. Unset provider selectors default to `local`; hosted deployments explicitly select `876` (Community builds bundle no `876` providers and fail at startup if `876` is selected).

## Keys

### Provider selectors

{% attribute name="IDENTITY_PROVIDER" type="enum" required=false in="env" default="local" %}
Identity provider (`local` or `876`). Selecting `local` uses built-in users, memberships, and sessions.
{% /attribute %}

{% attribute name="ENTITLEMENTS_PROVIDER" type="enum" required=false in="env" default="local" %}
Module entitlement provider (`local` or `876`). Defaults to `IDENTITY_PROVIDER` when unset, then `local`.
{% /attribute %}

{% attribute name="FLAGS_PROVIDER" type="enum" required=false in="env" default="local" %}
Feature-flag provider (`local` or `876`). Local flags live in `LocalFeatureFlag` `(organizationId, key)`, default off when missing, and are uncached.
{% /attribute %}

{% attribute name="STORAGE_PROVIDER" type="enum" required=false in="env" default="local" %}
File byte storage provider.

  {% enum-value value="local" default=true %}Persistent local disk directory (`disk` is an alias for `local`).{% /enum-value %}
  {% enum-value value="s3" %}Any S3-compatible bucket (AWS S3, Cloudflare R2, MinIO, Backblaze B2).{% /enum-value %}
  {% enum-value value="876" %}Hosted 876 Storage service (hosted builds only).{% /enum-value %}
{% /attribute %}

{% attribute name="BILLING_PROVIDER" type="enum" required=false in="env" default="local" %}
Billing provider (`local` or `876`). Local mode supports draft invoices with BigInt minor-unit amounts and EXCLUSIVE manual tax only (host finance project profitability returns `billing/local-unavailable`).
{% /attribute %}

{% attribute name="WORK_PROVIDER" type="enum" required=false in="env" default="local" %}
Work/calendar provider (`local` or `876`). Local mode persists events, participants, reminders, and recurrence config without dispatching notifications or external calendar sync.
{% /attribute %}

{% attribute name="TIME_PROVIDER" type="enum" required=false in="env" default="local" %}
Time provider (`local` or `876`). Local mode uses Projects' PostgreSQL timers, entries, and timesheets (`enabled: true` regardless of `TIME_API_URL`, UTC `YYYY-MM-DD` dates).
{% /attribute %}

{% attribute name="RUNTIME_FEATURES_PROVIDER" type="enum" required=false in="env" default="local" secondary=true %}
Runtime capabilities provider (`local` reports all Cloud capabilities false; `876` for hosted builds).
{% /attribute %}

{% attribute name="PREFERENCE_POLICY_PROVIDER" type="enum" required=false in="env" default="local" secondary=true %}
Edition preference-lock provider (`local` or `876`).
{% /attribute %}

### Database, local auth, and bootstrap admin

{% attribute name="PROJECTS_DATABASE_URL" type="string" required=true in="env" secret=true %}
PostgreSQL runtime connection string.
{% /attribute %}

{% attribute name="PROJECTS_DIRECT_DATABASE_URL" type="string" required=true in="env" secret=true %}
Direct/session PostgreSQL connection string used by `prisma migrate deploy`.
{% /attribute %}

{% attribute name="LOCAL_AUTH_SECRET" type="string" required=true in="env" secret=true %}
At least 32 random bytes (`openssl rand -hex 32`) required when `IDENTITY_PROVIDER=local` or `STORAGE_PROVIDER=local`. Signs 8-hour HS256 user tokens, 5-minute local service tokens, and disk storage URLs. Rotating it invalidates all active tokens and signed URLs immediately.
{% /attribute %}

{% attribute name="LOCAL_SERVICE_KEY" type="string" required=false in="env" secret=true %}
Separate >= 32-byte server-only operator key shared between the web app and API (`X-876-API-Key` or exchanged via `POST /service-tokens` for a 5-minute `X-876-Service-Token`). Grants full local operator authority across organizations; never expose to browsers or send to Core.
{% /attribute %}

{% attribute name="PROJECTS_WEB_URL" type="string" required=true in="env" %}
Browser web origin allowed for signed storage URLs and redirects (e.g. `http://localhost:3008`).
{% /attribute %}

{% attribute name="LOCAL_ADMIN_EMAIL" type="string" required=false in="env" secondary=true %}
Bootstrap administrator email read by `pnpm local:seed-admin`.
{% /attribute %}

{% attribute name="LOCAL_ADMIN_PASSWORD" type="string" required=false in="env" secret=true secondary=true %}
Bootstrap administrator password (>= 12 chars); remove from environment after running `pnpm local:seed-admin`.
{% /attribute %}

{% attribute name="LOCAL_ORGANIZATION_ID" type="string" required=false in="env" default="org_local" secondary=true %}
Bootstrap organization ID created by `pnpm local:seed-admin`.
{% /attribute %}

### Disk and S3 storage

{% attribute name="LOCAL_STORAGE_DIR" type="string" required=false in="env" %}
Absolute persistent directory path required when `STORAGE_PROVIDER=local|disk` (back up alongside PostgreSQL; ephemeral serverless filesystems cannot retain files). Supports `projects.planArtifact` (HTML, 1 MiB max) and `projects.attachment` (32 MiB max); 15-min signed PUT URLs, sandbox CSP + `no-store` reads, tombstoned deletes.
{% /attribute %}

{% attribute name="LOCAL_STORAGE_URL" type="string" required=false in="env" %}
Public API origin reachable by uploaders/readers when `STORAGE_PROVIDER=local|disk`.
{% /attribute %}

{% attribute name="S3_BUCKET" type="string" required=false in="env" %}
Existing S3-compatible bucket name required when `STORAGE_PROVIDER=s3`. Configure CORS to allow `PUT` and `GET` with `Content-Type` from `PROJECTS_WEB_URL`.
{% /attribute %}

{% attribute name="S3_REGION" type="string" required=false in="env" %}
Signing region required for `STORAGE_PROVIDER=s3` (e.g. `auto` for R2, `us-east-1` for MinIO).
{% /attribute %}

{% attribute name="S3_ACCESS_KEY_ID" type="string" required=false in="env" secret=true %}
Server-only S3 access key ID (required for `s3`).
{% /attribute %}

{% attribute name="S3_SECRET_ACCESS_KEY" type="string" required=false in="env" secret=true %}
Server-only S3 secret access key (required for `s3`).
{% /attribute %}

{% attribute name="S3_ENDPOINT" type="string" required=false in="env" secondary=true %}
Custom S3 endpoint URL for R2, MinIO, or B2 (unset defaults to AWS).
{% /attribute %}

{% attribute name="S3_FORCE_PATH_STYLE" type="boolean" required=false in="env" secondary=true %}
Defaults to `true` when `S3_ENDPOINT` is set and `false` otherwise.
{% /attribute %}

{% attribute name="S3_PUBLIC_URL" type="string" required=false in="env" secondary=true %}
Browser-facing presigned URL host when it differs from internal `S3_ENDPOINT` (e.g. Docker MinIO). Uploads expire in 15 min; read URLs default to 5 min (max 1 hour); keys stay server-internal (`files/<file id>`).
{% /attribute %}

### OpenID Connect (`AUTH_PROVIDER=oidc`)

Requires `IDENTITY_PROVIDER=local`. Password login remains enabled alongside OIDC for admin recovery. `GET /v1/auth/methods` exposes enabled methods (`password`, `oidc`). Uses PKCE `S256`, `state`, `nonce`, and a 10-minute signed `HttpOnly` attempt cookie. First sign-in requires a **verified** email and binds `(issuer, subject)` permanently.

{% attribute name="AUTH_PROVIDER" type="enum" required=false in="env" default="local" %}
Authentication method selector (`local` or `oidc`).
{% /attribute %}

{% attribute name="OIDC_ISSUER_URL" type="string" required=false in="env" %}
Issuer URL serving `/.well-known/openid-configuration` (HTTPS or loopback HTTP; required for `oidc`).
{% /attribute %}

{% attribute name="OIDC_CLIENT_ID" type="string" required=false in="env" %}
Registered OIDC client ID (required for `oidc`).
{% /attribute %}

{% attribute name="OIDC_CLIENT_SECRET" type="string" required=false in="env" secret=true %}
Server-only OIDC client secret sent via HTTP Basic auth (required for `oidc`).
{% /attribute %}

{% attribute name="PROJECTS_PUBLIC_URL" type="string" required=false in="env" %}
Public web origin; register `<PROJECTS_PUBLIC_URL>/callback` as the exact redirect URI (required for `oidc`).
{% /attribute %}

{% attribute name="OIDC_SCOPES" type="string" required=false in="env" default="openid email profile" secondary=true %}
Requested OIDC scopes.
{% /attribute %}

{% attribute name="OIDC_LABEL" type="string" required=false in="env" default="Single sign-on" secondary=true %}
Sign-in button label.
{% /attribute %}

{% attribute name="OIDC_DEFAULT_ORGANIZATION_ID" type="string" required=false in="env" secondary=true %}
Organization new OIDC users join as `OIDC_DEFAULT_ROLE` (default `member` with issue/comment access only); unset refuses users without an existing membership.
{% /attribute %}

{% attribute name="OIDC_ALLOWED_EMAIL_DOMAINS" type="string" required=false in="env" secondary=true %}
Comma-separated email domains allowed for first-time OIDC sign-in.
{% /attribute %}

## Precedence

1. Explicit `*_PROVIDER` environment variables are validated strictly at startup by `validateProviderConfiguration` (`apps/api/src/configuration/providers.ts`) with no silent fallback on invalid values.
2. `ENTITLEMENTS_PROVIDER` inherits `IDENTITY_PROVIDER` when unset, then defaults to `local`. All other unset selectors default to `local` (`STORAGE_PROVIDER=disk` normalizes to `local`).
3. Missing or invalid `S3_*`, `LOCAL_AUTH_SECRET` (< 32 bytes), or non-absolute `LOCAL_STORAGE_DIR` values abort startup with a single `ProviderConfigurationError` listing every problem.

## Examples

### Bootstrap self-hosted database and admin

```bash
pnpm --filter @876/projects-api db:deploy
pnpm --filter @876/projects-api generate
pnpm local:seed-admin
pnpm --filter @876/projects-api dev
```

Manage `LocalMembership.permissions` (exact keys from `projectsPermissionCatalog`; `role` alone grants nothing), `LocalModule`, and `LocalFeatureFlag` via `pnpm --filter @876/projects-api exec prisma studio` (hash any manual passwords with `hashLocalPassword`). Hosted-only admin calls return `identity/local-unavailable`.

```bash
# Run provider unit tests (no network/DB) or S3 contract tests against local MinIO
pnpm --filter @876/projects-api exec vitest run src/providers
S3_TEST_ENDPOINT=http://127.0.0.1:59000 pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts src/providers/storage/s3.minio.test.ts
```

## Under the hood

{% under-the-hood title="Under the hood" targetEntity="module:apps/api/providers" layer="internals" %}
Provider parsing and startup validation live in `apps/api/src/configuration/providers.ts`. Local authentication endpoints (`POST /local/auth/login`, `POST /local/auth/logout`, `POST /service-tokens`, `GET /v1/auth/methods`) live in `apps/api/src/modules/local-access/` and `apps/api/src/modules/host-services/`. Put password login behind HTTPS and an ingress rate limiter before public exposure.

{% source path="apps/api/src/configuration/providers.ts" symbol="validateProviderConfiguration" role="enforcer" /%}
{% source path="apps/api/src/providers/identity/local.ts" role="owner" /%}
{% source path="apps/api/src/providers/identity/oidc.ts" role="owner" /%}
{% source path="apps/api/src/providers/storage/local.ts" role="owner" /%}
{% source path="apps/api/src/providers/storage/s3.ts" role="owner" /%}
{% /under-the-hood %}
