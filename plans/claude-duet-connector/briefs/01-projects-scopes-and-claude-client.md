# Projects scopes and a Claude client in 876 identity

Issue: PROJ-781
Repository: 876-workspace/876 (monorepo), branch feature/claude-duet-connector. Edit only there. Do not commit.
Decisions: D02, D04, D09 in `plans/claude-duet-connector/decisions/` (876-projects repo).

Read `AGENTS.md` first, then the identity rules it routes to. D09 is open: confirm the live tracker
signs in through 876 identity before you start, and stop with a report if it doesn't.

## Objective

People can approve read-only or read-write access for the connector, and Claude has a client ID to sign
in with before Client ID Metadata Document support exists.

## Current code

- 876 Core OAuth in `apps/api/src/modules/oauth`: authorize, token, userinfo, revoke, introspect, consent
  and JWKS. Supports authorization code with S256 PKCE, public clients (`none` auth), refresh tokens
  with rotation and reuse detection, and offline_access. Access tokens are RS256 JWTs with
  `aud = app.clientId` (`oauth.service.ts`). Discovery has no `registration_endpoint`.

## Target shape

1. Add `projects:read` and `projects:write` to the scope list. Read tools need projects:read; write
   tools need projects:write. Discovery lists both.
2. Register a public client named "Claude" (seed or provisioning, whichever the module uses for
   first-party clients): `none` token auth, S256 PKCE required, redirect
   `https://claude.ai/api/mcp/auth_callback`, grant types authorization_code and refresh_token,
   offline_access allowed. No secret.
3. The consent screen shows that claude.ai is asking.
4. Confirm the token endpoint meets what Claude relies on: form-encoded bodies, answers within 10
   seconds (30 for refresh), rotating refresh tokens, `invalid_grant` for a dead refresh token. Fix
   only what fails.

## Constraints

- No client secret in source. Record the client ID where the owner can read it (report only, not a
  committed file).
- Skip Dynamic Client Registration (D04).
- Pre-launch: no compatibility aliases.

## Out of scope

Client ID Metadata Documents and resource indicators (Brief 10). The audience list (Brief 02).

## Verification

- [ ] 876 discovery lists projects:read and projects:write
- [ ] The Claude client completes authorization code with PKCE from `https://claude.ai/api/mcp/auth_callback` and gets a rotating refresh token
- [ ] Revoking in 876 makes the next refresh return `invalid_grant`
- [ ] The module's tests, typecheck and lint pass

## Deliverables

Code and tests on the branch, uncommitted. An Execution Report at `plans/claude-duet-connector/reports/NN-<brief name>.md` with Summary, Changes, Changed files, Verification (commands and results), Deviations and Known limitations.
