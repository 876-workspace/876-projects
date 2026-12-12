TITLE: HTTP entry point for the Projects MCP server
TYPE: Feature
SUMMARY: Serve the existing Projects MCP server over Streamable HTTP at /mcp, with a 401 gate and protected resource metadata, so Claude can reach it and start sign-in.

## Problem or use case

Claude custom connectors reach a remote MCP server over public HTTPS. The Projects MCP server is stdio only in production (`mcp/src/index.ts`), so Claude can't reach it, and OAuth sign-in only starts from a real 401. (read)

## Proposed capability

New `mcp/src/http.ts` in 876-projects, run as its own small Node process (inferred):

- Mount `createMcpHandler` from `@modelcontextprotocol/server` 2.0.0 at `/mcp`, the same call `mcp/src/protocol.test.ts` already uses with the Streamable HTTP client. (read)
- Answer with plain JSON and no session ID, so any instance can take any call. Keep MCP 2026-07-28 with legacy negotiation, as the stdio server does.
- Before the handler runs, check the bearer token. Missing or invalid: answer 401 with `WWW-Authenticate: Bearer resource_metadata="https://<projects host>/.well-known/oauth-protected-resource/mcp", scope="projects:read projects:write"`.
- A write tool called without projects:write: answer 403 with `error="insufficient_scope"`, which makes Claude ask the person to approve more access.
- Serve `/.well-known/oauth-protected-resource/mcp` and `/.well-known/oauth-protected-resource` (RFC 9728). `resource` must equal the connector URL exactly; `authorization_servers` lists only the 876 issuer (Claude uses only the first entry).
- Check each JWT against 876's JWKS: issuer, audience, expiry and scope.
- Keep the 876-specific token check in the hosted provider package (`PROJECTS_PROVIDERS_ENTRY` in `packages/projects-hosted`), so the open-source repo doesn't depend on 876. The HTTP entry and a small "who is calling" interface live in 876-projects.

## Alternatives considered

A route handler at `src/app/mcp/route.ts` in the web app saves one process but ties the MCP build to the web build. Worth it only if running a second process is a burden. A separate process leaves the Next build alone and can restart on its own; `mcp/` already builds with tsup and has `buildProjectsMcpServer`.

## Context

Build plan step 2. Size: M (inferred). Part of goal "876 Projects connector for Claude Duet".

## Acceptance criteria

- [ ] An unsigned POST to `/mcp` returns 401 with the `resource_metadata` header above
- [ ] Both protected resource metadata paths return the connector URL as `resource` and the 876 issuer as the only authorization server
- [ ] A valid 876 token with the right audience and scope reaches the MCP handler
- [ ] A write call without projects:write returns 403 `insufficient_scope`
- [ ] Tests drive the server over Streamable HTTP in the style of `mcp/src/protocol.test.ts`
