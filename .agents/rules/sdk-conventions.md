# Projects SDK conventions

**Read when:** changing SDK methods, contracts, transport, or adapter clients.

**Skip when:** the change does not affect SDK or adapter transport.

`sdk/` is the separately publishable `@876/projects` package. It is the only
public SDK in this repository. Web, MCP, CLI, and third parties use resource
methods such as `projects.issues.list()` and `projects.auth.login()`.

- SDK requests go only to Projects API. Authentication and service-token
  exchange also use Projects; provider origins never belong in adapters.
- `src/server/providers/` owns outbound Core, Billing, Storage, Work, and Time
  clients. Upstream service ownership and authorization remain unchanged.
- Shared contracts and transport primitives live in `sdk/src/`, including the
  folded contracts under `sdk/src/shared/`. SDK declarations must not reference
  `src/server`, Next.js, or another workspace package.
- Public exports point to compiled ESM and declarations in `sdk/dist/`.
  Repository tools use the `projects-source` condition. Preserve `.js` relative imports
  inside SDK source so emitted ESM works in ordinary Node.js.
- Credentials, URLs, request signals, and organization scope are explicit.
  An SDK type or visible button never substitutes for API authorization.
- Use plural resource names and `create`, `retrieve`, `list`, `search`,
  `update`, and `delete`; expose only operations the API supports. Specialized
  lifecycle verbs may describe existing domain workflows.
- Resource factories bind the shared Projects runtime. Reuse its request,
  response validation, and error handling; adapters must not duplicate HTTP
  clients or orchestration rules.
- Web browser mutations use the same-origin `/api` adapter. Server Components
  use the owning host client under `src/lib/clients/`. Keep credentials off the
  browser and preserve request-scoped user authority.
- Static service clients initialize lazily; request-scoped user clients bind
  the authenticated session. Never add a lazy `Proxy` to hide a wrong lifetime.
- Signed file URLs may transfer bytes directly to object storage. Metadata,
  upload creation/completion, resource links, and URL issuance use API.

Use `pnpm --filter @876/projects build` to verify publishable output and
`pnpm typecheck` to check all adapters. See
[development](../../docs/development/README.md).
