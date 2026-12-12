TITLE: Projects scopes and a Claude client in 876 identity
TYPE: Task
SUMMARY: Add projects:read and projects:write scopes to 876 identity and register a public OAuth client named Claude for the connector.

## Objective

Let people approve read-only or read-write access for the connector, and give Claude a client ID to sign in with before Client ID Metadata Document support exists.

## Requirements

- Add `projects:read` and `projects:write` to 876 Core OAuth's scope list (`apps/api/src/modules/oauth`). Read tools need projects:read; write tools need projects:write.
- Register a public client named "Claude": `none` token auth, S256 PKCE required, redirect `https://claude.ai/api/mcp/auth_callback`, grant types authorization_code and refresh_token, offline_access allowed. 876 already supports public clients, S256 PKCE and refresh rotation with reuse detection, so no code change is needed for the client itself. (read)
- The consent screen shows that claude.ai is asking.
- Token endpoint behaviour Claude relies on: form-encoded bodies, answers within 10 seconds (30 for refresh), rotating refresh tokens, `invalid_grant` for a dead refresh token. Confirm 876 meets these.
- People enter this client ID under Advanced settings when adding the connector, until the CIMD issue removes that step.

## Context

Gap 5; build plan step 1. Size: S (inferred). Skip Dynamic Client Registration: it creates a new client on every connection.

## Acceptance criteria

- [ ] 876 discovery lists projects:read and projects:write
- [ ] The Claude client completes authorization code with PKCE from `https://claude.ai/api/mcp/auth_callback` and gets a rotating refresh token
- [ ] Revoking in 876 makes the next refresh return `invalid_grant`
