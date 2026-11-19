---
title: Migrate scripts from Linear to 876 Projects GraphQL
summary: Point existing @linear/sdk scripts at 876 Projects with an integration credential and explicit GraphQL documents.
layer: guides
kind: how-to
sources:
  - apps/api/src/modules/linear-compat/linear-compat.routes.ts
  - apps/api/src/modules/linear-compat/linear-compat.service.ts
  - apps/api/src/modules/linear-compat/linear-compat.limits.ts
  - apps/api/src/modules/linear-compat/linear-compat.pagination.ts
replaces:
  - /root/projects/876-projects/docs/development/linear-compatibility.md
---

# Migrate scripts from Linear to 876 Projects GraphQL

876 Projects provides an opt-in, Linear-shaped GraphQL subset so existing `@linear/sdk` scripts can read and write issues against 876 Projects with minimal changes. Anything outside the supported subset fails with an `UNSUPPORTED` error rather than returning partial data.

## Before you begin

- Enable the **Integrations** module for your workspace.
- Create an 876 integration credential (`intc_<id>.<secret>`) with `projects:read` for queries and `projects:write` for mutations.

## Steps

{% steps variant="numbered" %}
{% step title="Configure LinearClient with your 876 API origin" scope="client" expanded=true %}
Pass your integration token as `apiKey` and point `apiUrl` at `/compat/linear/v1/graphql` on your 876 Projects API origin. Both `Authorization: <key>` (sent by `@linear/sdk`) and `Authorization: Bearer <key>` are accepted.

{% code language="ts" title="Initialize LinearClient" %}
```ts
import { LinearClient } from '@linear/sdk'

const linear = new LinearClient({
  apiKey: process.env.PROJECTS_INTEGRATION_TOKEN, // intc_<id>.<secret>
  apiUrl: 'https://<876-api-origin>/compat/linear/v1/graphql',
})
```
{% /code %}
{% /step %}

{% step title="Send explicit GraphQL documents through the raw client" scope="client" expanded=true %}
Avoid high-level SDK model helpers (such as `linear.viewer` or `linear.issues`), which request every field Linear defines and trigger `UNSUPPORTED` errors. Send explicit queries and mutations via the raw GraphQL client instead.

{% code language="ts" title="List issues with explicit fields" %}
```ts
const { data } = await linear.client.rawRequest(
  `query($first: Int, $after: String) {
     issues(first: $first, after: $after) {
       nodes { id identifier title priority state { name type } team { key } }
       pageInfo { hasNextPage endCursor }
     }
   }`,
  { first: 50 }
)
```
{% /code %}
{% /step %}

{% step title="Map identifiers, priorities, and unsupported operations" scope="client" expanded=true %}
Adapt scripts for the compatibility subset boundaries:

- **Identity:** Workspace, tenant, and actor derive solely from the integration credential; `viewer` returns the integration client ID, and `createAsUser` is rejected.
- **Priorities:** Use Linear numbers (`0` none, `1` urgent, `2` high, `3` medium, `4` low).
- **IDs and cursors:** Returned IDs are 876 IDs (`iss_...`), not Linear UUIDs. Cursors are opaque and scoped to the same list query.
- **Out-of-subset operations:** Use the 876 Projects REST API for user directory lookups, subscriptions, attachments, sub-issues, estimates, due dates, relations, archiving, deleting, or project and label creation.
{% /step %}
{% /steps %}

## What happens next

Queries and mutations execute against the teams visible to your integration credential, subject to safety bounds (maximum depth 8, maximum query cost 10,000, maximum page size 250, and 15-second timeout).

## When something goes wrong

| Problem | Cause | Fix |
| --- | --- | --- |
| `Unsupported: ...` error (`UNSUPPORTED`) | Request includes a field, argument, input key, or operation outside the compatibility subset (for example using high-level SDK model helpers or `includeArchived`) | Switch to explicit raw GraphQL documents containing only supported fields and arguments |
| HTTP `401` response instead of GraphQL JSON | Integration credential is invalid, malformed, or revoked | Issue a valid `intc_<id>.<secret>` token and verify `Authorization` header formatting |
| `FORBIDDEN` GraphQL error | Credential lacks `projects:read` or `projects:write`, or the Integrations module is disabled | Grant the required scope on the integration client and confirm the Integrations module is enabled |
| `DEPTH_LIMIT_EXCEEDED`, `COST_LIMIT_EXCEEDED`, or `TIMEOUT` | Query exceeds depth 8, cost 10,000, or 15 seconds | Reduce nesting depth, request fewer fields, or lower `first`/`last` page size |
| `BAD_USER_INPUT` on pagination | Combined `first` and `last`, combined `after` and `before`, or passed `last` without `before` | Use either forward (`first`/`after`) or backward (`last` with `before`) cursor pagination |

## See also

- Linear-compatible GraphQL reference (full query, mutation, filter, and error catalog).

{% under-the-hood title="Under the hood" targetEntity="module:apps/api/linear-compat" %}
Implemented in `apps/api/src/modules/linear-compat/` (`linear-compat.routes.ts`, `linear-compat.service.ts`, `linear-compat.limits.ts`, `linear-compat.pagination.ts`) and pinned by `@linear/sdk` contract tests in `apps/api/src/modules/linear-compat/__tests__/linear-compat.sdk-contract.test.ts`.

{% source path="apps/api/src/modules/linear-compat/linear-compat.routes.ts" symbol="LINEAR_COMPAT_PATH" role="owner" /%}
{% source path="apps/api/src/modules/linear-compat/linear-compat.limits.ts" symbol="MAX_QUERY_DEPTH" role="enforcer" /%}
{% source path="apps/api/src/modules/linear-compat/linear-compat.pagination.ts" symbol="MAX_PAGE_SIZE" role="enforcer" /%}
{% /under-the-hood %}
