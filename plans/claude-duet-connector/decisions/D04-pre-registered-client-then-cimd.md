# Pre-registered public Claude client first, then Client ID Metadata Documents; no Dynamic Client Registration

Issue: PROJ-781, PROJ-785

## Context

Claude identifies itself, in order, by a Client ID Metadata Document (only when the server advertises
`client_id_metadata_document_supported: true` and `none` auth), by Dynamic Client Registration, or by a
client ID typed under Advanced settings. It always sends S256 PKCE and uses redirect
`https://claude.ai/api/mcp/auth_callback`; Claude Code uses a loopback redirect on any port. 876 serves
OpenID discovery with no `registration_endpoint` and no CIMD support.

## Decision

First release: register one public client named "Claude" in 876 (`none` token auth, S256 PKCE required,
that redirect, authorization_code and refresh_token, offline_access allowed). People type its client ID
under Advanced settings when adding the connector. After the first release, add CIMD so the connector
is added by URL alone, and Claude Code works through its loopback redirect. Skip Dynamic Client
Registration.

## Rationale

876 already supports public clients and PKCE, so the first release needs configuration, not code.

## Alternatives considered

Dynamic Client Registration: creates a new client on every connection.

## Consequences

Until Phase 10, connecting takes one extra field, and Claude Code needs its own registered redirect.
