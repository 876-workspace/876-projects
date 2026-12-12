# HTTP entry point for the Projects MCP server

Issue: PROJ-776
Repository: 876-workspace/876-projects, branch feature/claude-duet-connector, for `mcp/`; and
876-workspace/876, branch feature/claude-duet-connector, for the hosted token check. Edit only there. Do not commit.
Decisions: D02, D03, D05, D08.
Starts after Brief 02 (it uses the audience check).

Read `AGENTS.md` first in each repository.

## Objective

Claude can reach the Projects MCP server over public HTTPS at `/mcp` and starts OAuth sign-in from a
real 401.

## Current code

- `mcp/src/index.ts`: stdio only in production.
- `mcp/src/protocol.test.ts`: serves the same server through `createMcpHandler` from
  `@modelcontextprotocol/server` 2.0.0 with the Streamable HTTP client, MCP 2026-07-28.
- `buildProjectsMcpServer` builds the server; `mcp/` builds with tsup.
- Hosted providers load through `PROJECTS_PROVIDERS_ENTRY` in `packages/projects-hosted` (monorepo).

## Target shape

1. New `mcp/src/http.ts`, its own small Node process with a tsup entry and a start script. Mount
   `createMcpHandler` at `/mcp`. Plain JSON responses, no session ID. Keep MCP 2026-07-28 with
   legacy negotiation.
2. Before the handler, check the bearer token. Missing or invalid: 401 with
   `WWW-Authenticate: Bearer resource_metadata="https://<projects host>/.well-known/oauth-protected-resource/mcp", scope="projects:read projects:write"`.
3. A write tool called without projects:write: 403 with `error="insufficient_scope"`.
4. Serve `/.well-known/oauth-protected-resource/mcp` and `/.well-known/oauth-protected-resource`
   (RFC 9728). `resource` equals the connector URL exactly; `authorization_servers` lists only the 876
   issuer. Connector URL and issuer come from environment variables.
5. A small "who is calling" interface in 876-projects (verified user, organization, scopes, raw token).
   The 876 implementation, checking each JWT against 876's JWKS for issuer, audience (Brief 02's list),
   expiry and scope, lives in `packages/projects-hosted` and loads through the provider entry.

## Constraints

- The open-source repo must not import anything 876-specific (D08).
- Don't change the stdio entry or the six gateway tools.
- No secrets in source.

## Out of scope

Per-request identity for tool calls (Brief 04). The typed tools (Brief 08). A route in the web app (D05).

## Verification

- [ ] An unsigned POST to `/mcp` returns 401 with the `resource_metadata` header above
- [ ] Both metadata paths return the connector URL as `resource` and the 876 issuer as the only authorization server
- [ ] A valid 876 token with the right audience and scope reaches the MCP handler
- [ ] A write call without projects:write returns 403 `insufficient_scope`
- [ ] Tests drive the server over Streamable HTTP in the style of `mcp/src/protocol.test.ts`

## Deliverables

Code and tests on the branch, uncommitted. An Execution Report at `plans/claude-duet-connector/reports/NN-<brief name>.md` with Summary, Changes, Changed files, Verification (commands and results), Deviations and Known limitations.
