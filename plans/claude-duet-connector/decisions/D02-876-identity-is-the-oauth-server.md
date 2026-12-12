# 876 identity is the OAuth server, with per-user sign-in

Issue: PROJ-781, PROJ-776

## Context

Claude custom connectors sign in by OAuth per user (recommended), by a fixed request header such as an
API key (beta, set by an Owner, one shared identity), or not at all. 876 identity (Core API,
`apps/api/src/modules/oauth` in the monorepo) is already an OAuth 2 and OpenID Connect server:
authorize, token, userinfo, revoke, introspect, consent and JWKS, with S256 PKCE, public clients,
rotating refresh tokens with reuse detection and offline_access. The hosted Projects API already checks
876 access tokens and accepts a person's token in `x-actor-session-token`.

## Decision

876 identity is the connector's authorization server. The protected resource metadata names the 876
issuer as the only `authorization_servers` entry. Scopes are `projects:read` and `projects:write`; a
write without projects:write gets 403 `insufficient_scope` so Claude asks for more access. The MCP server
checks each JWT against 876's JWKS (issuer, audience, expiry, scope) and calls the Projects API with its
own service credential plus the person's token in `x-actor-session-token`. The API stays the one place
that decides permissions.

## Rationale

Changes and comments carry the person's name, and the connector can never do more than they can in the
app. No second login to build.

## Alternatives considered

- Fixed API key header: beta, Owner-set, one shared identity, so work wouldn't carry the person's name.
- A separate login inside the MCP server: duplicates 876 identity.

## Consequences

Depends on D09: the live tracker must sign people in through 876 identity.
