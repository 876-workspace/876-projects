# Phase 4b: Projects service boundary (PROJ-6)

The web host and MCP use the Projects SDK for product data and service-token
exchange. Projects API selects outbound integrations through its provider
registry. Storage, Billing, and Work provider interfaces use Projects-owned
contracts, with only the operations Projects consumes.

## Endpoints and SDK

`projects.host.<capability>.<resource>.<method>()` calls a fixed
`POST /v1/host/<capability>/<resource>/<method>` endpoint. Dots in a nested
resource or method become path segments, and camelCase names become kebab-case
(for example `resourceLinks.create` uses `/storage/resource-links/create`).
Request bodies are typed argument
tuples; each route validates its own Zod schema. There is no arbitrary upstream
URL, resource lookup, or method dispatcher. These are service-authorized API
operations; they are not browser routes. Existing same-origin web routes remain
the browser boundary.

| Capability  | Operations                                                                                                                                                                                                                                                                                                                                                     |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| +           | `platform`                                                                                                                                                                                                                                                                                                                                                     | `users.retrieve`, `memberships.listRouting`, `subscriptions.retrieve`, `subscriptions.create`, `organizations.create`, `provisioning.retrievePublished`, `features.evaluate`, `features.evaluateDetails` |
| `workspace` | `members.list`, `members.retrieveMe`, `appMemberships.listForMember`, `appMemberships.create`, `appMemberships.update`, `appMemberships.delete`, `orgAppRoles.list`, `employees.list`, `groups.list`                                                                                                                                                           |
| `account`   | `appMemberships.me.retrieve`                                                                                                                                                                                                                                                                                                                                   |
| `storage`   | `files.retrieve`, `files.createReadUrl`, `files.delete`, `uploads.create`, `uploads.complete`, `resourceLinks.list`, `resourceLinks.create`, `resourceLinks.delete`                                                                                                                                                                                            |
| `billing`   | `projects.list`, `projects.profitability`                                                                                                                                                                                                                                                                                                                      |
| `time`      | `entries.list`, `entries.retrieve`, `entries.create`, `entries.update`, `entries.delete`, `timers.retrieve`, `timers.start`, `timers.stop`, `timers.discard`, `timesheets.list`, `timesheets.retrieve`, `timesheets.create`, `timesheets.submit`, `timesheets.recall`, `timesheets.approve`, `timesheets.reject`, `timesheetEvents.list`, `summaries.retrieve` |

Additional endpoints:

- `GET /v1/host/time/configuration`: SDK `host.timeConfiguration()`. Returns
  whether the API's Time provider is configured. MCP retains the existing
  Projects time-entry fallback when Time is disabled or a Projects-only filter
  is requested; configuration outages surface as errors.
- `POST /service-tokens`: SDK `createProjectsServiceCredential()`. Accepts only
  audience `projects`, forwards the caller's original key to the identity
  provider, and preserves its resulting scope and organization. It never
  substitutes the API's own service credential.

`host.withContext({ accessToken, organizationId, actorUserId, requestId })`
binds request-scoped authority. Workspace, Account access, Billing projections,
and web Time operations retain their original user token. Platform bootstrap
and Storage retain service authority. MCP Time retains operator authority and
its configured actor. The existing `projects.platform.manage` guard protects
each host operation; capture-only and worker delegation credentials cannot use
this surface. Upstream services continue enforcing their permissions. Expected
upstream error codes/messages and resource payloads remain compatible.

Implementation owners:

- `apps/projects-api/src/modules/host-services/`: explicit routes, validation,
  and provider-backed service operations.
- `apps/projects-api/src/providers/`: outbound SDK adapters and bounded provider
  interfaces. Time and Account SDK dependencies now belong to this API too.
- `packages/projects/src/host-contracts/`: Projects-owned input/output schemas
  and narrow operation interfaces; no external service SDK type dependencies.
- `packages/projects/src/resources/host*.ts`: typed SDK operations using only
  the Projects transport.
- `apps/projects/src/lib/clients/`: host facades that bind user sessions without
  constructing external service clients. Bootstrap reads avoid Team actor
  resolution because that resolution itself needs Workspace membership reads.
- `apps/projects-mcp/src/{time-client,service-credential,server,doctor}.ts`:
  Projects-only transport, API-owned Time discovery, and token bootstrap.

## Remaining direct 876 calls

Only web authentication/session establishment remains outside Projects API:

- `apps/projects/src/app/api/auth/[...path]/route.ts` bridges the bounded Core
  `/auth/*` surface and copies response cookies onto the web origin.
- `apps/projects/src/app/callback/route.ts` exchanges the single-use OAuth code
  at Core `/auth/callback`, forwarding the resulting session cookies on the
  web origin and preserving duplicate-callback handling.
- `apps/projects/src/app/login/_components/embedded-auth.tsx` and
  `apps/projects/src/app/register/_components/registration-auth.tsx` construct
  the Account authentication widget client. Its auth URLs use the web host's
  same-origin auth bridge.

Local session-cookie verification remains in the web host; it makes no network
request. Core experiment resolver helpers are pure functions and now evaluate
through the Projects-backed platform facade. Remaining imports of Billing,
Storage, Time, Work, Workspace, and platform DTOs in UI/test files are type-only;
they do not call services. Dependency manifests and Next transpilation entries
are also not service calls. MCP has no remaining direct Core or Time calls.

Signed upload/download URLs still send file bytes to the object store directly,
as required by canonical Storage ownership. Creating/completing upload sessions,
metadata, links, and read-URL issuance all go through Projects API.

`API_URL` remains in the web example solely for the authentication bridges.
Billing, Storage, Work, and Time origins belong only in the API environment.
MCP needs only the Projects API origin and its existing service credential.
