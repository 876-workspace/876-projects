---
title: Execute a Linear-compatible GraphQL operation
summary: Run queries and mutations in the Linear-compatible GraphQL subset using an 876 integration credential.
layer: reference
kind: endpoint
sources:
  - apps/api/src/modules/linear-compat/linear-compat.routes.ts
  - apps/api/src/modules/linear-compat/linear-compat.service.ts
  - apps/api/src/modules/linear-compat/linear-compat.limits.ts
  - apps/api/src/modules/linear-compat/linear-compat.pagination.ts
  - apps/api/src/modules/linear-compat/linear-compat.errors.ts
replaces:
  - /root/projects/876-projects/docs/development/linear-compatibility.md
---

# Execute a Linear-compatible GraphQL operation

Exposes a strict, opt-in subset of Linear's GraphQL schema backed by 876 Projects data and integration credentials. Requires the workspace `integrations` module.

## Execute a Linear-compatible GraphQL operation

{% endpoint method="POST" path="/compat/linear/v1/graphql" auth="Integration credential (intc_<id>.<secret>) with projects:read or projects:write" dataScope="Teams visible to the authenticated integration client" %}
Executes a single GraphQL query or mutation inside the Linear compatibility subset. Identity derives exclusively from the credential (`Authorization: <key>` or `Authorization: Bearer <key>`).

{% attribute name="query" type="string" required=true in="body" %}
GraphQL document requesting only supported root operations, fields, and arguments. Unknown fields or arguments fail with `UNSUPPORTED`.
{% /attribute %}

{% attribute name="variables" type="object" required=false in="body" %}
Optional map of GraphQL variable values.
{% /attribute %}

{% attribute name="operationName" type="string" required=false in="body" %}
Optional operation name when the document defines multiple named operations.
{% /attribute %}

{% returns status=200 type="GraphQLResponse" %}
Returns a standard GraphQL envelope `{ data, errors? }`. Invalid or revoked credentials fail before GraphQL execution with HTTP `401`.
{% /returns %}

{% code-tabs syncKey="codeLanguage" %}
{% code language="curl" title="Query issues" kind="request" panel="aside" %}
```bash
curl -X POST "https://api.876.example/compat/linear/v1/graphql" \
  -H "Authorization: Bearer <YOUR_INTEGRATION_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"query":"query($first:Int){ issues(first:$first){ nodes{ id identifier title priority state{ name type } team{ key } } pageInfo{ hasNextPage endCursor } } }","variables":{"first":50}}'
```
{% /code %}
{% code language="json" title="200 Response" kind="response" panel="aside" %}
```json
{
  "data": {
    "issues": {
      "nodes": [
        {
          "id": "iss_01example",
          "identifier": "ENG-1",
          "title": "Verify webhook retry backoff",
          "priority": 2,
          "state": { "name": "In Progress", "type": "started" },
          "team": { "key": "ENG" }
        }
      ],
      "pageInfo": {
        "hasNextPage": false,
        "endCursor": null
      }
    }
  }
}
```
{% /code %}
{% /code-tabs %}
{% /endpoint %}

## Supported operations and fields

| Surface | Supported items |
| --- | --- |
| Queries | `viewer`, `teams`, `team`, `issues`, `issue`, `projects`, `project`, `cycles`, `workflowStates`, `issueLabels`, `comments` |
| Mutations | `issueCreate`, `issueUpdate`, `commentCreate` |
| Issue fields | `id`, `identifier`, `number`, `title`, `description`, `priority`, `createdAt`, `updatedAt`, `state`, `team`, `assignee`, `project`, `cycle`, `labels` |
| Issue filters | `id`, `team`, `state`, `assignee`, `project`, `cycle`, `priority`, `labels`, `and`, `or` |
| Pagination | Relay `first`/`after` or `last`/`before` (never mixed; `last` requires `before`), `orderBy` (`createdAt` or `updatedAt`), default page size `50`, max `250`; returns `nodes`, `edges`, `pageInfo` |
| Comments | Requires `filter: { issue: { id: { eq } } }`; accepts either 876 ID or identifier (such as `ENG-1`) |
| Workflow state types | `backlog`, `unstarted`, `started`, `completed`, `canceled` |
| Priority numbers | `0` none, `1` urgent, `2` high, `3` medium, `4` low |

## Explicitly rejected inputs and known gaps

- **Rejected rather than ignored:** Unknown fields and arguments (such as `includeArchived`) and `User.name`/`User.email` for non-viewer users fail with `UNSUPPORTED`. Disallowed mutation inputs also fail: `issueCreate` rejects `parentId`, `estimate`, `dueDate`, `subscriberIds`, `templateId`, `createAsUser`, and `sortOrder`; `issueUpdate` rejects `teamId`, `parentId`, `estimate`, `dueDate`, `subscriberIds`, and `sortOrder`; `commentCreate` rejects `parentId` and `createAsUser`.
- **Unsupported domains:** `users`/`user` queries (Core directory is never disclosed to integration credentials; assignees and comment authors expose `id` only), GraphQL subscriptions, attachments, documents, webhooks, roadmaps, initiatives, sub-issues, and delete/archive/project/label mutations.

## Errors

Every GraphQL error carries `extensions.code` (note that `@linear/sdk` surfaces only the error message string, not `extensions.code`):

{% errors title="Linear compatibility errors" searchable=true %}
{% error code="UNSUPPORTED" status=200 retryable=false %}
Requested field, argument, input property, query, or operation is outside the supported subset (message starts with `Unsupported:`).
{% /error %}
{% error code="BAD_USER_INPUT" status=200 retryable=false %}
Invalid request syntax, cursor, page size, pagination combination, or field value.
{% /error %}
{% error code="NOT_FOUND" status=200 retryable=false %}
Referenced record does not exist or is not visible to the credential.
{% /error %}
{% error code="FORBIDDEN" status=200 retryable=false %}
Integration credential lacks `projects:read` (for queries) or `projects:write` (for mutations).
{% /error %}
{% error code="DEPTH_LIMIT_EXCEEDED" status=200 retryable=false %}
Query exceeded the maximum depth of 8.
{% /error %}
{% error code="COST_LIMIT_EXCEEDED" status=200 retryable=false %}
Query exceeded the maximum cost budget of 10,000.
{% /error %}
{% error code="TIMEOUT" status=200 retryable=true %}
Query execution exceeded the 15-second request timeout.
{% /error %}
{% error code="GRAPHQL_PARSE_FAILED" status=200 retryable=false %}
Document failed GraphQL parsing.
{% /error %}
{% error code="GRAPHQL_VALIDATION_FAILED" status=200 retryable=false %}
Document failed GraphQL schema validation.
{% /error %}
{% /errors %}

{% under-the-hood title="Under the hood" targetEntity="module:apps/api/linear-compat" %}
Mounted at `LINEAR_COMPAT_PATH = '/compat/linear/v1/graphql'` in `apps/api/src/modules/linear-compat/linear-compat.routes.ts` behind integration client authentication and `integrations` module gating. Bounds are enforced by `MAX_QUERY_DEPTH = 8`, `MAX_QUERY_COST = 10_000`, `REQUEST_TIMEOUT_MS = 15_000`, and `MAX_PAGE_SIZE = 250`.

{% source path="apps/api/src/modules/linear-compat/linear-compat.routes.ts" symbol="LINEAR_COMPAT_PATH" role="owner" /%}
{% source path="apps/api/src/modules/linear-compat/linear-compat.service.ts" role="owner" /%}
{% source path="apps/api/src/modules/linear-compat/linear-compat.limits.ts" symbol="MAX_QUERY_COST" role="enforcer" /%}
{% source path="apps/api/src/modules/linear-compat/linear-compat.pagination.ts" symbol="MAX_PAGE_SIZE" role="enforcer" /%}
{% /under-the-hood %}
