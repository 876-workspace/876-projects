# Migrating from Linear: the compatible GraphQL endpoint

876 Projects exposes an opt-in, Linear-shaped GraphQL subset so existing
`@linear/sdk` scripts can read and write issues against 876 with minimal
changes. It is a compatibility subset, not a Linear clone: anything outside it
fails loudly with an `UNSUPPORTED` error instead of returning partial data.

Contract tests pin `@linear/sdk` (exact version in `apps/api/package.json`) and
run it against the router with mocked services:
`apps/api/src/modules/linear-compat/__tests__/linear-compat.sdk-contract.test.ts`.

## Pointing the SDK at 876

- Endpoint: `POST /compat/linear/v1/graphql` on the 876 API origin.
- Module: the workspace must have the `integrations` module enabled.
- Credential: an 876 integration credential (`intc_<id>.<secret>`) with
  `projects:read` (queries) and `projects:write` (mutations).

```ts
import { LinearClient } from '@linear/sdk'

const linear = new LinearClient({
  apiKey: process.env.PROJECTS_INTEGRATION_TOKEN, // intc_<id>.<secret>
  apiUrl: 'https://<876-api-origin>/compat/linear/v1/graphql',
})
```

The SDK sends the key as `Authorization: <key>`; the endpoint also accepts
`Authorization: Bearer <key>`. Identity comes only from the credential: the
workspace, tenant, and acting client are resolved from it, never from request
variables, headers, or `createAsUser`. `viewer` returns the credential's client
(`id` is the integration client id), and writes are attributed to it.

## Use explicit documents

The SDK's typed model helpers (for example `await linear.viewer`) request every
field Linear defines, including fields outside this subset, so they fail with
`UNSUPPORTED`. Send explicit documents through the raw client:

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

## Supported surface

| Area | Supported |
| --- | --- |
| Queries | `viewer`, `teams`/`team`, `issues`/`issue`, `projects`/`project`, `cycles`, `workflowStates`, `issueLabels`, `comments` |
| Mutations | `issueCreate`, `issueUpdate`, `commentCreate` |
| Issue fields | `id identifier number title description priority createdAt updatedAt state team assignee project cycle labels` |
| Pagination | Relay `first`/`after` and `last`/`before`, `orderBy: createdAt\|updatedAt`, max page size 250, default 50; `nodes`, `edges`, `pageInfo` |
| Issue filter | `id`, `team`, `state`, `assignee`, `project`, `cycle`, `priority`, `labels`, `and`, `or` |
| Comments | Requires `filter: { issue: { id: { eq } } }`; issues accept the id or the identifier (`ENG-1`) |

Priority uses Linear numbers: 0 none, 1 urgent, 2 high, 3 medium, 4 low.
Workflow state `type` is one of backlog, unstarted, started, completed,
canceled. Issues are limited to teams visible to the credential.

## Unsupported surface and error behavior

Responses are standard GraphQL (`HTTP 200` with `errors`). Every error carries
`extensions.code`:

| Code | Meaning |
| --- | --- |
| `UNSUPPORTED` | Field, argument, input field, query, or operation outside the subset (message starts `Unsupported:`) |
| `BAD_USER_INPUT` | Invalid request, cursor, page size, or value |
| `NOT_FOUND` | Referenced object missing or not visible to the credential |
| `FORBIDDEN` | Credential lacks `projects:read` or `projects:write` |
| `DEPTH_LIMIT_EXCEEDED`, `COST_LIMIT_EXCEEDED`, `TIMEOUT` | Query bounds (depth 8, cost 10,000, 15 s) |
| `GRAPHQL_PARSE_FAILED`, `GRAPHQL_VALIDATION_FAILED` | Malformed GraphQL |

`@linear/sdk` surfaces the message (`Unsupported: ...`) but does not preserve
`extensions.code`; inspect a raw response if you need the code. An invalid or
revoked credential returns a normal 876 `401` and is not a GraphQL result.

Rejected rather than ignored:

- Unknown fields and arguments on any type (for example `includeArchived`).
- `issueCreate` input: `parentId`, `estimate`, `dueDate`, `subscriberIds`,
  `templateId`, `createAsUser`, `sortOrder`.
- `issueUpdate` input: `teamId`, `parentId`, `estimate`, `dueDate`,
  `subscriberIds`, `sortOrder`.
- `commentCreate` input: `parentId`, `createAsUser`.
- Combining `first`/`last` or `after`/`before`; `last` without `before`.
- `User.name`/`User.email` for users other than `viewer`.

## Known gaps

- `users` and `user` are `UNSUPPORTED`: the Core directory is not disclosed to
  integration credentials. Assignees and comment authors expose only `id`.
- Subscriptions are `UNSUPPORTED`; poll with `updatedAt` ordering instead.
- Attachments and other Linear-hosted objects (documents, uploads, webhooks,
  integrations, roadmaps, initiatives) are not part of the subset. Move files
  separately and link them in descriptions or comments.
- Sub-issues/parents, estimates, due dates, subscribers, templates, and
  issue relations are not supported.
- Mutations other than the three above (archive, delete, create project or
  label) do not exist; use the 876 REST API.
- Ids are 876 ids (`iss_...`), not Linear UUIDs. Cursors are opaque and valid
  only for the same list.
