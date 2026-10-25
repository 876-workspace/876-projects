# Self-hosted API providers

The Projects API supports local identity, flags, disk storage, draft billing,
calendar work and time tracking without calling 876 services. Each provider is
selected independently; unset selectors retain the hosted `876` implementation.
Local records use separate `projects_local_*` tables in the Projects PostgreSQL
database and do not read or change hosted Core/Billing records.

**Current client limitation:** the existing Next.js sign-in/account adapters and
MCP service-token exchange still depend on Core. These provider implementations
make the API independently usable; setting API selectors alone does not convert
those client login flows. Use the local API login or operator key below. Moving
those remaining clients to the Projects auth boundary is still required for an
entirely standalone browser/MCP experience.

## Configure

Use the Node/pnpm versions in the repository manifests and a PostgreSQL instance
you administer. Run `pnpm install` from the repository root. Copy
`apps/projects-api/.env.example` to `apps/projects-api/.env` and configure:

```dotenv
PROJECTS_DATABASE_URL=postgresql://projects:password@127.0.0.1:5432/projects
PROJECTS_DIRECT_DATABASE_URL=postgresql://projects:password@127.0.0.1:5432/projects
IDENTITY_PROVIDER=local
FLAGS_PROVIDER=local
STORAGE_PROVIDER=local
BILLING_PROVIDER=local
WORK_PROVIDER=local
TIME_PROVIDER=local
LOCAL_AUTH_SECRET=<at-least-32-random-bytes>
LOCAL_SERVICE_KEY=<a-separate-secret-of-at-least-32-random-bytes>
LOCAL_STORAGE_DIR=/srv/projects/files
LOCAL_STORAGE_URL=http://localhost:4030
PROJECTS_WEB_URL=http://localhost:3008
LOCAL_ADMIN_EMAIL=admin@example.org
LOCAL_ADMIN_PASSWORD=<a-password-of-at-least-12-characters>
LOCAL_ORGANIZATION_ID=org_local
```

Generate secrets with `openssl rand -hex 32`. Keep credentials server-side.
`API_URL`, OAuth/JWKS settings, `API_876_SECRET_KEY`, and Billing/Work/Storage
service URLs are unnecessary for API capabilities selected as local. They remain
required when selecting their corresponding hosted providers. Other optional
integrations, such as GitHub and AI vendors, need their own credentials if used.

`LOCAL_SERVICE_KEY` is optional, but enables the operator-only routes that do not
accept a user session. It grants full operator authority across local
organizations; distribute it only to trusted server processes. Local user tokens
are separate credentials and never grant this operator tier.

## Migrate and provision the first administrator

Verify both database URL variables identify **your self-hosted database**. Run
these commands from the repository root; migration deployment is an explicit
operator action, not something the provider performs on startup:

```bash
pnpm --filter @876/projects-api db:deploy
pnpm --filter @876/projects-api generate
pnpm --filter @876/projects-api local:seed-admin
pnpm --filter @876/projects-api dev
```

The seed creates the organization, password-hashed user, active membership,
current catalog permissions, commercial modules and a Projects tenant with its
default work structure. Re-running it preserves existing passwords, permissions,
module choices and membership state. Remove `LOCAL_ADMIN_PASSWORD` from the
environment after provisioning. The default organization ID is `org_local`.
No migration or seed has been applied to any remote database as part of this
change.

## Authenticate

Send JSON to `POST /local/auth/login`:

```json
{"email":"admin@example.org","password":"your password","organizationId":"org_local"}
```

The `{ data: { token, expiresAt }, error: null }` response contains an eight-hour
HS256 bearer token. Send it as `Authorization: Bearer <token>` to session-enabled
Projects endpoints. `POST /local/auth/logout` with that bearer revokes the session.
Session verification checks its signature, issuer, audience, expiry, persisted
session, active user, active organization and current membership. Access reads
permissions and modules from the database on every request. Disabling a member
or revoking a session takes effect immediately. Rotating `LOCAL_AUTH_SECRET`
invalidates all existing local sessions and signed storage URLs.

For operator endpoints, send `X-876-API-Key: <LOCAL_SERVICE_KEY>` directly to the
Projects API. Do not use the hosted SDK's Core service-token exchange with this
key. A hosted service-token header is rejected in local identity mode, including
when accompanied by a valid local operator key. Put the API behind HTTPS and an
ingress login rate limit before exposing password login publicly.

## Manage local access and flags

Local identity currently has operator-managed database records rather than a
user-management UI. Use Prisma Studio against your local database:

```bash
pnpm --filter @876/projects-api exec prisma studio
```

`LocalMembership.permissions` holds exact permission keys from
`projectsPermissionCatalog`; the `role` label alone grants nothing.
`LocalModule` stores enabled capabilities for each organization. Keep module
entitlements, permissions and rollout flags distinct. `LocalFeatureFlag` uses
the composite key `(organizationId, key)` and an `enabled` boolean. Missing flags
are off, inactive organizations resolve no flags, and local evaluation is not
cached. New organizations, users and memberships are persisted in the matching
local models; hash passwords with `hashLocalPassword`, never store plaintext.
Group synchronization is unavailable because local identity has no Core groups.

## Disk storage

`STORAGE_PROVIDER=local` and `STORAGE_PROVIDER=disk` select the same implementation.
Give the API exclusive write access to a persistent `LOCAL_STORAGE_DIR`; back up
that directory together with PostgreSQL. `LOCAL_STORAGE_URL` is the public API
origin reachable by uploaders and artifact readers. `PROJECTS_WEB_URL` allows the
browser's origin on signed storage URLs. Disk mode requires a persistent server
or shared durable volume; ephemeral serverless filesystems cannot retain files.

The provider accepts `projects.planArtifact` (HTML, 1 MiB maximum) and
`projects.attachment` (32 MiB maximum), preserving each route's purpose and
audience. Upload creation returns a signed 15-minute PUT URL.
Send the exact bytes and declared Content-Type, then complete the upload through
the owning Projects operation. Completion checks the on-disk size. Reads use
short-lived signed URLs and require a ready file. Bytes are served as attachments
with sandbox CSP and no-store caching. Server-generated file IDs prevent path
traversal; signed URLs bind operation, file ID and expiry. Upload URLs cannot
overwrite an existing disk object. Deletes tombstone metadata; physical files
are retained for operator-managed cleanup. Storage does not enforce per-tenant
quotas in this initial local implementation.

Local resource-link listing returns an empty list: no resource-link creation
method exists in the current provider interface. Artifact file references are
stored by Projects. Imported attachments that depend on external Storage links
are not discovered by this local adapter.

S3 is future work. `@aws-sdk/client-s3` is not a dependency of the API, so this
phase adds no S3 SDK, `S3_*` variables or `s3` selector. Selecting `s3` fails with
the supported-provider list rather than silently using disk.

## Other local providers

- **Billing:** persists/retrieves draft invoices, isolates organizations and
  enforces idempotency keys. Explicit nonnegative integer minor-unit amounts
  use exact BigInt arithmetic. Only EXCLUSIVE manual tax calculations are
  supported. Catalog-only prices and inclusive-tax invoices return error values.
  No payment capture, invoice sending or financial-service synchronization runs.
- **Work:** persists calendars, events, participants, reminders and recurrence
  configuration in PostgreSQL. Lists filter by organization, user, context and
  event range; mutations are organization-scoped. Local mode does not dispatch
  reminders, expand recurring occurrences or synchronize external calendars.
- **Time:** selects Projects' existing PostgreSQL-backed timers, entries and
  timesheets. There are no external Time methods in the provider contract.

## Verification

The provider tests use repository fakes and a temporary directory, with no
network or database connections:

```bash
NODE_OPTIONS=--max-old-space-size=8192 pnpm --filter @876/projects-api typecheck
pnpm --filter @876/projects-api exec vitest run src/providers
```
