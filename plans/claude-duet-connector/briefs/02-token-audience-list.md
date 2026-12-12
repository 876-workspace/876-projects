# Token audience list in the hosted Projects API

Issue: PROJ-780
Repository: 876-workspace/876 (monorepo), branch feature/claude-duet-connector. Edit only there. Do not commit.
Decision: D03.
Another worker edits `apps/api/src/modules/oauth` at the same time (Brief 01). Do not edit it.

Read `AGENTS.md` first.

## Objective

Tokens issued to the Claude client pass verification in the hosted Projects API and the
`x-actor-session-token` check.

## Current code

- 876 identity sets `aud = app.clientId` (`apps/api/src/modules/oauth/oauth.service.ts`).
- `packages/projects-hosted/src/providers/identity/session-verifier.ts` accepts one expected audience,
  `OAUTH_AUDIENCE`, checked against JWKS and introspection.
- The Projects API verifies a person's token passed in `x-actor-session-token`
  (`ACTOR_SESSION_TOKEN_HEADER` in `apps/api/src/http/person-attestation.ts` in 876-projects) before
  acting as that person.

## Target shape

Replace `OAUTH_AUDIENCE` with `OAUTH_AUDIENCES`, a comma-separated list (the web app's client and the
Claude client). A token passes when its `aud` (string or array) contains any listed value. Export the
check so the MCP server's token verification (Brief 03) uses the same function. Update environment
examples and hosted deploy configuration that set `OAUTH_AUDIENCE`.

## Constraints

Pre-launch: replace the single value outright, no alias. Keep secrets out of source.

## Out of scope

RFC 8707 resource indicators (Brief 10).

## Verification

- [ ] A token issued to the Claude client passes the session verifier and `x-actor-session-token` checks
- [ ] A token issued to a client not on the list is rejected
- [ ] The web app's sign-in keeps working
- [ ] Unit tests cover string and array audiences

## Deliverables

Code and tests on the branch, uncommitted. An Execution Report at `plans/claude-duet-connector/reports/NN-<brief name>.md` with Summary, Changes, Changed files, Verification (commands and results), Deviations and Known limitations.
