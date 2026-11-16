# Projects formal GitHub issues

876 Projects is the authoritative, exhaustive work tracker. GitHub Issues are a
selected repository-facing publication layer. External work items, development
links, and Delivery execution records have separate persistence and UI boundaries.
GitHub closure never completes a Projects issue or implementation run unless status mapping is explicitly enabled for the repository.

## Formal content

`@876/projects/formal-issue` owns strict Bug/Feature/Task schemas, title validation,
explicit type mappings, publication recommendations, criterion selection and a
deterministic Markdown renderer. Empty sections are omitted. Formal criteria
express behavior or substantial technical outcomes; verification commands and
execution evidence stay in Delivery. Issue Forms follow the same section names.

Publication requires a reviewed structured document. Neither the API nor UI
copies the internal description, comments, implementation plan or reports into
GitHub. Publication editing preserves the richer internal work item. Titles have
no type prefixes or Projects identifiers. Security-sensitive flags, designated
sensitive labels, recognized credentials and caller-supplied publication markers
are rejected. Human review still has to identify sensitive customer/incident prose.

## Persistence and identity

`ExternalWorkItemLink` retains tenant/work-item/repository identity, GitHub ID,
node ID, number, URL, native type identity/renderer metadata, snapshot, origin, availability, reviewed formal document and
last published body hash. External ID uniqueness is tenant/provider scoped so a
logical GitHub issue cannot silently move between Projects work items. Repository and numeric fields are nullable for future providers; GitHub operations require both. One work
item can link issues in multiple repositories; equal issue numbers in different
repositories are valid. Repository display names and URLs can refresh after rename.

`ExternalPublication` reserves one opaque token per work item/repository before
creation. Insert-on-conflict reservations plus compare-and-set claims admit one
creator. The body ends with an opaque hidden marker and formal schema version.
No tenant, user or execution identity is embedded in it.

After uncertain creation or a local save failure, retry retrieves the known remote
number or scans updated repository issues for the token, including closed issues.
It never blindly repeats creation. An uncertain attempt without a recoverable
remote identity remains pending for operator reconciliation; absence from a listing
cannot prove that an in-flight creation failed. Definitive provider rejection can
release the claim. Unlink retains the reservation so subsequent publication recovers
the same GitHub issue. Link and activity persistence share a database transaction.

## GitHub App authorization

Projects API owns GitHub transport. The narrow provider returns normalized data
and stable Projects errors. Installation tokens are scoped to one stable GitHub
repository ID and remain server-side. App credentials use the following secrets:

- `PROJECTS_GITHUB_APP_ID`
- `PROJECTS_GITHUB_APP_PRIVATE_KEY` (PKCS#8 RSA PEM; literal newline escapes accepted)
- `PROJECTS_GITHUB_WEBHOOK_SECRET`

A trusted platform operator registers an App installation to one workspace through
`PUT /v1/organizations/:organizationId/github/installation` with `installationId`.
The provider verifies the App installation and records its account identity.
Registration cannot rebind an existing installation to another tenant. This setup
operation deliberately has no browser route. Project administrators can then
connect an associated Projects repository using its installation and stable GitHub
repository IDs in `/settings/github`. Connecting an unregistered installation fails.

The GitHub App needs repository Metadata read and Issues read/write. Native issue
types are discovered per repository; the provider retains their node identity and
uses the REST API's type name when applying a discovered type. Missing native types,
permissions or optional label decoration produce warnings after successful core
publication. Fields are a later capability and are explicitly advertised as
unavailable; the base integration does not depend on organization fields.

Repository registration and project association remain available independently of the Delivery module; the settings UI can register and associate existing repositories without making GitHub calls.

Project settings persist publication policy, primary repository, type mappings and
explicit public-label mappings. Default is `suggest`. Manual and suggest require
an explicit action; automatic has a reserved contract but no automatic worker or
UI enablement. Disabled prevents publication/link/update while reads and refresh
remain available. Nothing bulk-publishes historical work.

## Publication and explicit synchronization

Preview checks policy, associated/authorized repository, type mapping, formal
content and security. It searches open and closed issues for possible matches.
Similarity is a candidate, never proof of duplication. Publish repeats validation;
possible matches require explicit acknowledgement or linking an existing issue.
Already-linked publication returns the relationship for the resolved repository.
Ambiguous repository selection is never satisfied by choosing an arbitrary link.

Core success is remote identity plus persisted relationship and activity. Optional
metadata failures return published-with-warnings. Linking always fetches GitHub's
metadata and validates uniqueness. Unlink only removes the local relationship.
Remote close/reopen is not exposed as a normal Projects operation.

`projects_read resource github_issue` returns the internal work-item summary, external issue and
relationship as separate objects, along with remote hash and sync status. Explicit
updates require that hash. Changed remote title/body needs reviewed overwrite
approval; an intervening body edit still conflicts even with overwrite enabled.
Content and type updates are explicit. Refresh updates snapshots without importing
GitHub bodies or discussions. Inaccessible issues retain historical links marked
unavailable. Identity changes return a reconciliation conflict rather than rebinding.
GitHub's API does not offer a shared transaction with Projects; writes are recovery
oriented, not an assertion of transactional remote creation.

## API, MCP and UI

Runtime Zod contracts generate OpenAPI at `GET /v1/organizations/:organizationId/github/openapi`.
The typed `externalWorkItems` client owns list, preview, publish, link, retrieve,
refresh, update, unlink and operator configuration requests. API routes use
route-local internal/session authorization with `issues.view` or `issues.edit`;
configuration is platform-tier. Browser BFF routes additionally enforce app
permissions and stamp the verified actor. Actor, before/after metadata and timestamps
are recorded in Projects activity.

MCP provides `projects_read resource github_issue`, the `github_issue.publish` workflow, `projects_write resource github_issue action link`,
`projects_read resource github_issue`, `projects_write resource github_issue action refresh`, `projects_write resource github_issue action update`, and
`projects_write resource github_issue action unlink`. Preview/get are read-only. Refresh needs write scope because
it persists a local snapshot. Tools never expose installation credentials.

External tracking appears separately from Delivery in the issue sidebar. The review
modal supports structured editing, exact body preview, warnings and duplicate/link
choices. Remote updates show current content before overwrite approval. Issue lists
include compact GitHub references and `github=linked|not-linked|open|closed` filters.
Briefs, implementation context and handoffs include concise references rather than
GitHub execution logs or duplicated discussion.

`formatGitHubPrReferences` emits `Fixes` only when callers explicitly indicate full
resolution and the default branch. Partial/non-default-branch PRs use `Refs`;
cross-repository references use owner/repository names. PR development links remain.

## Inbound webhooks

The Code module (`src/server/modules/code`) owns GitHub ingress. `POST /webhooks/github`
verifies HMAC over raw bytes in constant time before parsing, rejects oversized
(over 1 MiB) and malformed payloads, and acknowledges unknown event kinds with 202
without a receipt. Accepted events: `issues`, `pull_request`, `push`, `create`,
`delete`, `installation`, `installation_repositories`, `repository`,
`pull_request_review`, `pull_request_review_comment`, `check_run`, `check_suite`,
`deployment_status` and `issue_comment`. Facts are extracted at receipt, so PR bodies,
commit messages, review text and comment text are never queued or stored; only
identifiers, states, logins, ids and timestamps are. Issue payloads enqueue only
installation/repository/issue IDs; comments on plain issues are receipt-only.

Durable receipts deduplicate deliveries and lease processing to one worker.
`/internal/github/webhooks/process` accepts platform credentials or `CRON_SECRET`;
`/internal/github/webhooks/retention` deletes processed receipts older than 30 days
and clears older payloads. Pull request state is one `CodePullRequest` per repository
and number, written by the same functions for webhooks and
`POST .../code/repositories/:repositoryId/pull-requests/:number/reconcile`. An event
older than the stored `pull_request.updated_at` is skipped, merged is sticky, and
check events change the rollup only for the stored head SHA. Installation removal or
suspension and repository removal retain links and history and block provider writes
with `projects/github-integration-removed`. Repository renames rewrite stored link URLs.

Workers resolve workspace-authorized connections and, for issue events, fetch current
remote state, so out-of-order payloads do not reverse truth. Snapshots reject stale
timestamps. Transient provider failures retain receipts with bounded exponential
backoff. Unlinked external issues never automatically create Projects work items.
Snapshot refreshes generate activity only when metadata changes.

## Verification and rollout

Domain, transport, provider, service, authorization, MCP and UI tests cover happy
paths and failures. `pnpm --filter @876/projects-api test:github-db` additionally
exercises actual Postgres uniqueness, concurrent token claims, retry persistence,
transaction rollback, independent lifecycle, multi-repository identity and webhook
leases. Its configuration refuses any database other than the isolated loopback
`github_integration_test_20261003` database on port 55438.

For test migrations, explicitly set **both** `PROJECTS_DATABASE_URL` and
`PROJECTS_DIRECT_DATABASE_URL` to the disposable database. Prisma uses the direct
URL for migrations; setting only the runtime URL does not change migration target.
The migration contains additive tables/constraints only and no historical publication.
Deploy the service/UI and configure the App intentionally; source implementation
alone does not activate a GitHub installation.

Historical import through ImportJob, opt-in per-repository sync (inbound and two-way),
loop prevention via hidden markers, per-field conflict resolution, and status mapping are
supported in slice G4. Advanced organization fields, automatic publication without review,
and Jira/Linear body merge workflows remain separate later work.
