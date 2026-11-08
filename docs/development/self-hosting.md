# Self-hosted API providers

The Projects API supports local identity, flags, disk storage, draft billing,
calendar work and time tracking without calling 876 services, and can keep files on disk or in any S3-compatible bucket. Each provider is
selected independently; an unset selector is `local` (storage `disk`). Hosted
deployments must select `876` explicitly (see `deploy/876-hosted.env.example`).
Local records use separate `projects_local_*` tables in the Projects PostgreSQL
database and do not read or change hosted Core/Billing records.

The phase 4b host-service boundary now supports local directory, workspace,
account and Time reads and mutations as described below. The web app provides local browser sign-in with an HttpOnly session cookie. MCP can exchange the local operator key at the Projects
service-token boundary without contacting Core.

## Configure

Use the Node/pnpm versions in the repository manifests and a PostgreSQL instance
you administer. Run `pnpm install` from the repository root. Copy
`apps/api/.env.example` to `apps/api/.env` and configure:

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

The web app also needs `IDENTITY_PROVIDER=local`, `PROJECTS_API_URL` and the same server-only `LOCAL_SERVICE_KEY` in its root environment. Open `/login` and use the bootstrap email, password and organization identifier.

`LOCAL_SERVICE_KEY` enables the operator-only routes that do not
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
pnpm local:seed-admin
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
{
  "email": "admin@example.org",
  "password": "your password",
  "organizationId": "org_local"
}
```

The `{ data: { token, expiresAt }, error: null }` response contains an eight-hour
HS256 bearer token. Send it as `Authorization: Bearer <token>` to session-enabled
Projects endpoints. `POST /local/auth/logout` with that bearer revokes the session.
Session verification checks its signature, issuer, audience, expiry, persisted
session, active user, active organization and current membership. Access reads
permissions and modules from the database on every request. Disabling a member
or revoking a session takes effect immediately. Rotating `LOCAL_AUTH_SECRET`
invalidates all existing local sessions, local service tokens and signed storage URLs.

For operator endpoints, send `X-876-API-Key: <LOCAL_SERVICE_KEY>` directly to the
Projects API. The Projects `POST /service-tokens` endpoint exchanges that key
with `{ "audience": "projects" }` for a five-minute
HS256 token signed with `LOCAL_AUTH_SECRET`. Send its `accessToken` in
`X-876-Service-Token`. Its issuer and token type are distinct from user sessions
and hosted tokens. Omitting `organizationId` retains the key's full operator
authority, as required by the current Projects operator and host routes. Optional
organization-bound tokens cannot act for another organization or satisfy the
platform operator tier. Hosted
tokens and requests containing both key and token headers are rejected. Do not
send the local key to Core. Put the API behind HTTPS and an
ingress login rate limit before exposing password login publicly.

## Sign in with OpenID Connect

Set `AUTH_PROVIDER=oidc` (default `local`) to let people sign in with an
identity provider you run or rent. Sessions are still the local sessions
described above, so everything after sign-in is unchanged. Password sign-in
stays available alongside it, which keeps the seeded administrator able to
recover access. `AUTH_PROVIDER=oidc` requires `IDENTITY_PROVIDER=local`.

| Variable                       | Required | Meaning                                                                                                        |
| ------------------------------ | -------- | -------------------------------------------------------------------------------------------------------------- |
| `OIDC_ISSUER_URL`              | yes      | Issuer URL; `/.well-known/openid-configuration` must exist under it. `https` (or loopback `http`).             |
| `OIDC_CLIENT_ID`               | yes      | Client identifier registered with the provider.                                                                |
| `OIDC_CLIENT_SECRET`           | yes      | Client secret, sent with HTTP Basic client authentication. Server-only.                                        |
| `PROJECTS_PUBLIC_URL`          | yes      | Public web origin. The redirect URI is `<PROJECTS_PUBLIC_URL>/callback`; register exactly that.                |
| `OIDC_SCOPES`                  | no       | Defaults to `openid email profile`.                                                                            |
| `OIDC_LABEL`                   | no       | Button text; defaults to `Single sign-on`.                                                                     |
| `OIDC_DEFAULT_ORGANIZATION_ID` | no       | Organization new sign-ins join as `OIDC_DEFAULT_ROLE` (default `member`). Unset means no one joins by sign-in. |
| `OIDC_ALLOWED_EMAIL_DOMAINS`   | no       | Comma-separated domains allowed to sign in for the first time.                                                 |

The API checks the authorization code with PKCE (S256), the `state` and `nonce`,
the identity token signature against the provider keys, and its issuer, audience
and expiry. The sign-in attempt is held in a ten-minute signed value in an
`httpOnly` cookie, so a restart or another API instance does not break an attempt.

The first sign-in for an `(issuer, subject)` pair needs a **verified** email. It
links to the existing local user with that email, or creates one with no password.
The link is stored, so later sign-ins ignore email changes. Organization
membership always comes from the local directory:

- A user with memberships signs in to `OIDC_DEFAULT_ORGANIZATION_ID` if they
  belong to it, otherwise their first active membership.
- A user with none is added to `OIDC_DEFAULT_ORGANIZATION_ID` as a `member` who
  can view and work on issues and comments (no settings, delivery or member
  administration). Without that variable, or when the organization does not
  exist, sign-in is refused. Grant more access in Projects afterwards.

`GET /v1/auth/methods` returns the enabled methods
(`{ "data": { "methods": [{ "kind": "password" }, { "kind": "oidc", "label": "…" }] } }`)
and the sign-in page renders from it. The SDK exposes it as `fetchAuthMethods`.

Provider notes (check each vendor's documentation for current console steps; only
the issuer URL, client credentials and redirect URI matter to Projects):

- **Clerk**: create an OAuth application and use its discovery endpoint as the
  issuer URL.
- **Auth0**: the tenant URL with a trailing `/` removed is the issuer; create a
  Regular Web Application.
- **Keycloak**: the issuer is `https://<host>/realms/<realm>`; create a
  confidential client with standard flow.

## Run with Docker Compose

`docker-compose.yml` runs PostgreSQL, a one-shot migration, the API and the web app
from the repository's `Dockerfile` (`--target api` and `--target web`). Everything is
configured through environment variables in a `.env` file next to the compose file;
the compose file contains no secret values and refuses to start while a required one
is unset.

Required:

| Variable            | Meaning                                                                             |
| ------------------- | ----------------------------------------------------------------------------------- |
| `POSTGRES_PASSWORD` | Password for the bundled PostgreSQL (database `projects`, user `projects`).         |
| `LOCAL_AUTH_SECRET` | At least 32 random bytes (`openssl rand -hex 32`). Signs sessions and storage URLs. |
| `LOCAL_SERVICE_KEY` | A separate 32-byte secret shared by the web app and the API.                        |

Optional (defaults in parentheses): `PROJECTS_PUBLIC_URL` (`http://localhost:3008`) and
`PROJECTS_API_PUBLIC_URL` (`http://localhost:4030`) must be the browser-facing origins
when you put the stack behind a domain; they are compiled into the web build, so
rebuild the web image after changing them. `AUTH_PROVIDER` (`local`) with the
`OIDC_*` variables enables OpenID Connect sign-in. `STORAGE_PROVIDER` (`local`, files
on the `storage-data` volume) can be `s3` with the `S3_*` variables.

First run:

```sh
openssl rand -hex 16   # POSTGRES_PASSWORD
openssl rand -hex 32   # LOCAL_AUTH_SECRET, then again for LOCAL_SERVICE_KEY
docker compose up -d --build
docker compose run --rm -e LOCAL_ADMIN_EMAIL=you@example.org \
  -e LOCAL_ADMIN_PASSWORD='a password of 12+ characters' \
  api pnpm --filter @876/projects-api local:seed-admin
```

Then open `http://localhost:3008`, sign in with that email, that password and the
organization identifier `org_local` (or `LOCAL_ORGANIZATION_ID` if you set it).

Upgrade: pull the new source, run `docker compose up -d --build`; the `migrate` service
applies new migrations before the API starts. Back up the `postgres-data` volume
(`docker compose exec postgres pg_dump -U projects projects > backup.sql`) and the
`storage-data` volume (or your S3 bucket) before every upgrade. The images keep the
workspace dependencies, so they are large; they are not yet published to a registry.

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
Host clients can read routing memberships, users, subscriptions, feature decisions,
workspace members and the current account's Projects membership. Workspace and
account reads require an active local session for the requested organization.
Hosted organization/subscription provisioning, app-role administration, employee
directories and group operations return explicit `identity/local-unavailable`
errors; local access remains operator-managed through the records above.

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

Resource-link creation, listing and deletion persist in
`projects_local_resource_links` (migration `20261027120000_local_resource_links`).
Links require an authorized ready file with matching owner and source app.
Lists omit inaccessible or deleted files; link deletion tombstones the association.
Hosted Storage records are not imported automatically.

## S3-compatible storage

`STORAGE_PROVIDER=s3` keeps the bytes in any S3-compatible bucket (AWS S3,
Cloudflare R2, MinIO, Backblaze B2). File records, ownership checks, upload
rules and error codes are the same as disk storage; only the bytes and the URLs
differ. Browsers upload and download directly through short-lived presigned
URLs (uploads expire after 15 minutes; read URLs after 5 minutes by default,
at most 1 hour). Upload URLs are signed for the exact content type and size the
session was created with, and `complete` re-checks both against the stored
object before a file becomes ready. Object keys are generated by the server
(`files/<file id>`) and never leave the API.

| Variable               | Required | Meaning                                                                                                                                          |
| ---------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `S3_BUCKET`            | yes      | Existing bucket. The API does not create it.                                                                                                     |
| `S3_REGION`            | yes      | Signing region (`auto` for R2, `us-east-1` for most MinIO setups).                                                                               |
| `S3_ACCESS_KEY_ID`     | yes      | Access key. Server-only; never expose it to the browser.                                                                                         |
| `S3_SECRET_ACCESS_KEY` | yes      | Secret key. Server-only.                                                                                                                         |
| `S3_ENDPOINT`          | no       | Endpoint URL for R2, MinIO, B2 and other non-AWS services. Unset means AWS.                                                                      |
| `S3_FORCE_PATH_STYLE`  | no       | `true` or `false`. Defaults to `true` when `S3_ENDPOINT` is set and `false` otherwise.                                                           |
| `S3_PUBLIC_URL`        | no       | Address browsers reach when it differs from `S3_ENDPOINT` (for example MinIO behind Docker networking). Presigned URLs are signed for this host. |

Startup fails with one message naming every missing or invalid `S3_*`
variable. The bucket needs CORS that allows `PUT` and `GET` from the Projects
web origin with the `Content-Type` header. Back up the bucket together with
PostgreSQL: the database holds the file records and the bucket holds the bytes.
Deleting a file marks its record deleted and removes the object on a best-effort
basis; a failed removal leaves an unreachable object because no read URL is
issued for a deleted file.

To run the contract tests against a real server, start MinIO and set
`S3_TEST_ENDPOINT` (they are skipped otherwise):

```bash
docker run -d -p 127.0.0.1:59000:9000 -e MINIO_ROOT_USER=minioadmin \
  -e MINIO_ROOT_PASSWORD=minioadmin123 bitnamilegacy/minio:latest
S3_TEST_ENDPOINT=http://127.0.0.1:59000 pnpm --filter @876/projects-api exec \
  vitest run --config vitest.config.ts src/providers/storage/s3.minio.test.ts
```

## Other local providers

- **Billing:** persists/retrieves draft invoices, isolates organizations and
  enforces idempotency keys. Explicit nonnegative integer minor-unit amounts
  use exact BigInt arithmetic. Only EXCLUSIVE manual tax calculations are
  supported. Catalog-only prices and inclusive-tax invoices return error values.
  No payment capture, invoice sending or financial-service synchronization runs.
  Host finance project listings and profitability return explicit
  `billing/local-unavailable` errors because priced snapshots and rates belong
  to hosted Billing.
- **Work:** persists calendars, events, participants, reminders and recurrence
  configuration in PostgreSQL. Lists filter by organization, user, context and
  event range; mutations are organization-scoped. Local mode does not dispatch
  reminders, expand recurring occurrences or synchronize external calendars.
- **Time:** selects Projects' existing PostgreSQL-backed timers, entries and
  timesheets, with `enabled: true` regardless of `TIME_API_URL`. Host methods
  adapt worker IDs to local user IDs and use the existing tenant-scoped Time
  service, including locks, approval transitions and audit events. User sessions
  can access only their own organization and worker; trusted operator clients
  can supply an actor and worker. Dates use UTC `YYYY-MM-DD`. Entries require
  a `projects/project/<id>` context or `projects/work-item/<id>` with a parent
  project. Manual entries accept timestamps or a work date plus duration.
  Unsupported external contexts, source types, independent work-date updates,
  deletion reasons and submit/recall notes return explicit errors. Existing
  tables do not retain source provenance: running entries project as `timer`,
  completed entries as `manual`. Lists support filters and cursor pagination;
  summaries group persisted minutes by worker, day, context and approval status.

## Verification

The provider tests use repository fakes and a temporary directory, with no
network or database connections:

```bash
NODE_OPTIONS=--max-old-space-size=8192 pnpm --filter @876/projects-api typecheck
pnpm --filter @876/projects-api exec vitest run src/providers
```
