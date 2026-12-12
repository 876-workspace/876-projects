TITLE: Client ID Metadata Documents and resource indicators in 876 identity
TYPE: Feature
SUMMARY: Support Client ID Metadata Documents and RFC 8707 resource indicators in 876 identity, so anyone can add the connector by URL alone and tokens are bound to the connector URL.

## Problem or use case

Until this lands, people must type the Claude client ID under Advanced settings. 876 serves OpenID discovery but has no `registration_endpoint` and no CIMD support, and its token audience is the client ID rather than the resource. (read)

## Proposed capability

- Advertise `client_id_metadata_document_supported: true` in discovery, with `none` auth.
- At `/oauth/authorize`, fetch and check Claude's metadata URL as the client ID. Claude Code then works through its loopback redirect on any port too.
- Add RFC 8707 resource indicators so tokens name the connector URL as audience, which the MCP spec prefers. This replaces the audience list workaround.
- After this, consider a directory listing for the connector.

## Alternatives considered

Dynamic Client Registration: skipped, because it creates a new client on every connection.

## Context

Gap 9; build plan step 5. Size: M (inferred). Not needed for the first release.

## Acceptance criteria

- [ ] Claude Duet adds the connector by URL with no client ID typed
- [ ] Claude Code connects through a loopback redirect
- [ ] Access tokens carry the connector URL as audience when Claude sends a resource indicator
