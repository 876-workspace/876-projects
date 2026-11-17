# Sources

These are the files and web pages this documentation uses.

## Repository

| Path | Used for |
| --- | --- |
| `plans/stripe-style-documentation/research/C-standard-for-any-model.md` | Page shape, lede, parameter sentences, and tone. |
| `plans/stripe-style-documentation/research/A-stripe-anatomy.md` | What the Stripe research already recorded. |
| `plans/mcp-tool-surface/plan.md` | The six tools, the measured before sizes, the target sizes, resource summaries, and the 27 workflow names. |
| `plans/mcp-tool-surface/guidance/tools.json` | Tool names, titles, descriptions, annotations, and input schemas. |
| `plans/mcp-tool-surface/guidance/agent-text.md` | Server instructions, describe layout, and error sentences. |
| `plans/mcp-tool-surface/inventory.csv` | All 229 legacy-tool rows. Counted here: read 107, write 66, workflow 27, cli 18, context 8, session 3. |
| `mcp/src/gateway/messages.ts` | Result first lines and error sentences. |
| `mcp/src/gateway/read.ts`, `write.ts`, `describe.ts`, `context.ts`, `session.ts`, `workflow.ts` | Handler behavior. |
| `mcp/src/gateway/projection.ts`, `idempotency.ts`, `context-sections.ts`, `resolve.ts` | Summary fields, idempotency, section caps, and authority errors. |
| `mcp/src/gateway/*.test.ts` and `mcp/src/operations/registry.test.ts` | Every request and response example. |
| `mcp/src/operations/registry.ts`, `catalog.ts`, `types.ts` | Dispatch order, operator refusal, and catalog fields. |
| `mcp/src/server.ts` | Only the six gateway tools are registered on the server. |
| `mcp/src/tool-authorization.ts` | Credential refusal text. |
| `mcp/src/gateway/summaries.ts` | Resource summaries and the operation-summary rule. |

Tool descriptions for the 27 workflows were read from the `description` passed to `registerTool` in `mcp/src` (and from `DOCS_TOOL_TEXT` and `PLAN_IMPORT_DESCRIPTION` where the registration points there).

## Web

Fetched 2026-11-16.

Stripe documents many resources behind one request envelope: idempotency keys, shared errors, and per-request expansion. It does not offer one generic tool whose schema you fetch later.

- [Idempotent requests](https://docs.stripe.com/api/idempotent_requests). Stripe API v1 saves the status and body after execution begins, keeps a key at least 24 hours, and rejects a retry whose parameters differ. `GET` and `DELETE` do not take a key.
- [Errors](https://docs.stripe.com/api/errors). Error `type` is one of `api_error`, `card_error`, `idempotency_error`, or `invalid_request_error`. Handling is documented at [Handling errors](https://docs.stripe.com/api/errors/handling).
- [The API reference home](https://docs.stripe.com/api). One reference, one page per resource and per action.

Kubernetes documents a small set of verbs over many resource types, plus a discovery document and a dry run.

- [Kubernetes API concepts](https://kubernetes.io/docs/reference/using-api/api-concepts/). Resource types, get and list, and dry run. Dry run is the `dryRun` query parameter on `POST`, `PUT`, `PATCH`, and `DELETE`. `dryRun=All` runs admission and validation and does not persist the object.
- [The Kubernetes API](https://kubernetes.io/docs/concepts/overview/kubernetes-api/). The Discovery API lists resource names, versions, and supported operations, and it does not include resource schemas. Those schemas are in the OpenAPI document. The OpenAPI v2 warning says the published validation rules may not be complete, and usually are not. `kubectl apply --dry-run=server` runs the applicable validation and the admission checks.

The Model Context Protocol documents a generic tool list. Each tool still carries its own input schema in that list.

- [Tools (2025-06-18)](https://modelcontextprotocol.io/specification/2025-06-18/server/tools). Clients discover tools with `tools/list` and invoke them with `tools/call`. A tool has `name`, optional `title`, `description`, and `inputSchema`. `outputSchema` is optional. Tool failures return `isError: true`. Protocol failures use a JSON-RPC error. A server may notify `notifications/tools/list_changed`.

876 keeps the six tool schemas small and stable, and serves each operation schema from `projects_describe` or from the first invalid input. It does not change the tool list during the connection.

## See also

- [How the six tools work](overview.md)
- [Handle errors](errors.md)
