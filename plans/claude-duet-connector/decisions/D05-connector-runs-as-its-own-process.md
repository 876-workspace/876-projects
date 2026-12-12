# Connector runs as its own process from mcp/

Issue: PROJ-776

## Context

`mcp/` builds with tsup and has the server factory (`buildProjectsMcpServer`). Production runs it over
stdio only (`mcp/src/index.ts`). `mcp/src/protocol.test.ts` already serves it through `createMcpHandler`
from `@modelcontextprotocol/server` 2.0.0 with the Streamable HTTP client, on MCP 2026-07-28.

## Decision

Add `mcp/src/http.ts`, a small Node process served at `/mcp` on the Projects host behind the web app's
TLS proxy. Plain JSON responses and no session ID, so any instance takes any call. Keep MCP 2026-07-28
with legacy negotiation, as the stdio server does.

## Rationale

Leaves the web app's Next build alone and restarts on its own.

## Alternatives considered

A route handler at `src/app/mcp/route.ts` in the web app: saves a process but ties the MCP build to the
web build. Worth it only if a second process becomes a burden.

## Consequences

One more process to deploy and route.
