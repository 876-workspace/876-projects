TITLE: Projects API accepts more than one token audience
TYPE: Enhancement
SUMMARY: Let the Projects API and the MCP server accept a list of 876 token audiences, so tokens issued to the Claude client pass verification.

## Current behaviour

876 identity sets an access token's audience to the client ID it was issued to (`aud = app.clientId` in `apps/api/src/modules/oauth/oauth.service.ts`). The hosted Projects API session verifier (`packages/projects-hosted/src/providers/identity/session-verifier.ts` in the monorepo) accepts one expected audience, `OAUTH_AUDIENCE`. Tokens issued to the Claude client would fail `x-actor-session-token` checks. (read)

## Proposed change

Replace `OAUTH_AUDIENCE` with `OAUTH_AUDIENCES`, a short list: the web app's client and the Claude client. Apply the same check in the MCP server's token verification. Later, add RFC 8707 resource indicators to 876 so tokens name the connector URL itself, which the MCP spec prefers (tracked in the resource indicators issue).

## Context

Gap 4; build plan step 1. Size: S (inferred). Pre-launch: replace the single value outright, no compatibility alias.

## Acceptance criteria

- [ ] A token issued to the Claude client passes the session verifier and `x-actor-session-token` checks
- [ ] A token issued to a client not on the list is rejected
- [ ] The web app's sign-in keeps working
