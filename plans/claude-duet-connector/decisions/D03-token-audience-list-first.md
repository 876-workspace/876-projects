# Token audience: accept a list first, resource indicators later

Issue: PROJ-780, PROJ-785

## Context

876 identity sets an access token's audience to the client ID it was issued to (`aud = app.clientId`
in `apps/api/src/modules/oauth/oauth.service.ts`). The hosted session verifier
(`packages/projects-hosted/src/providers/identity/session-verifier.ts`) accepts one expected audience,
`OAUTH_AUDIENCE`. Tokens issued to the Claude client would fail. The MCP spec prefers tokens that name
the resource (RFC 8707).

## Decision

First release: replace `OAUTH_AUDIENCE` with `OAUTH_AUDIENCES`, a short list (the web app's client and
the Claude client), in the Projects API and the MCP server's token check. Pre-launch, so no
compatibility alias. After the first release, add RFC 8707 resource indicators to 876 so tokens name
the connector URL; that replaces the list.

## Rationale

The list is a small change in one verifier; resource indicators touch 876's authorize and token
endpoints and can wait.

## Alternatives considered

Resource indicators first: correct long term but delays the first release.

## Consequences

Every new client that calls the Projects API on a person's behalf must be added to the list until
Phase 10 lands.
