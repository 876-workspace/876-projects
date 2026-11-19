---
title: Agent connect OAuth architecture
summary: PKCE loopback and RFC 8628 device authorization client, version-2 credentials storage, token refresh, and planned server OAuth endpoints.
layer: internals
kind: architecture
sources:
  - cli/src/integration/connect.ts
  - cli/src/integration/connect-oauth.ts
  - cli/src/integration/credentials.ts
  - cli/src/integration/hook-run.ts
replaces:
  - /root/projects/876-projects/docs/architecture/agent-connect.md
---

# Agent connect OAuth architecture

`eight76 connect` replaces raw `876_sk_` platform keys for interactive users with per-user, per-device OAuth 2.0 grants. The CLI client (`cli/src/integration/connect.ts`, `connect-oauth.ts`, `credentials.ts`) is implemented and tested; the server-side authorization endpoints remain pending implementation in Core (hosted) and the local identity provider (self-hosted).

## Authorization flow

1. **Discovery (RFC 8414):** Fetches `<origin>/.well-known/oauth-authorization-server` (default origin `https://projects.87six.dev` / `PROJECTS_WEB_URL` or `--url <origin>`) to read `authorization_endpoint`, `token_endpoint`, optional `device_authorization_endpoint`, public `client_id` (default `projects-cli`), and `projects_api_url`.
2. **Grant selection:**
   - **Desktop (RFC 7636 + RFC 8252 §7.3):** Opens a one-shot loopback callback listener on `http://127.0.0.1:<ephemeral-port>/callback`, requires mandatory PKCE `S256` and `state` validation, and launches the browser consent page `/connect`.
   - **Headless / `--device` (RFC 8628):** Automatically selected when stdin is not a TTY; requests `device_code` and `user_code` and polls `token_endpoint` honoring `interval`, `slow_down`, and `expires_in`.
3. **Token exchange:** Requests scopes `projects.mcp`, `projects.sessions`, `offline_access` (no `--scope` override flag). Token responses carry 876 extension fields (`user_id`, `organization_id`, `organization_name`, `project_id`, `project_key`, `device_id`). When absent, hooks fall back to `PROJECTS_PROJECT_KEY` / `PROJECTS_PROJECT_ID`.
4. **Harness wiring and verification:** Runs non-interactive `detectTargets` + `setupTarget` across all detected harnesses, then runs `doctor`, exiting `0` only if every check passes.

## Version-2 credentials storage and refresh

`cli/src/integration/credentials.ts` stores credentials at `~/.config/876/credentials.json` enforced to mode `0600` on every write (including token refreshes):

- **Version 1 (legacy `eight76 login`):** Flat platform-key shape. Running `eight76 login` rewrites version 1 and drops any connect session.
- **Version 2 (`eight76 connect`):** Stores `{ version: 2, connect: { origin, clientId, user, device, organization, project, tokenEndpoint, issuedAt, tokens } }` while preserving legacy version-1 fields verbatim so older readers keep working.
- **Single refresh helper:** `readConnectAccessToken(homeDir)` loads the connect session, refreshes near-expiry or expired access tokens against the cached `tokenEndpoint`, and atomically persists rotated tokens at `0600`. Hooks consume it via `createConnectServiceCredential` (`x-876-service-token`) in `cli/src/integration/hook-run.ts`.

## Pending server OAuth endpoints

Server-side OAuth routes are not yet present in `apps/api/src/modules/` or `src/app/`. The contract expected by `connect-oauth.ts` comprises:

| Endpoint | Contract |
| --- | --- |
| `/.well-known/oauth-authorization-server` | RFC 8414 discovery metadata including `client_id` and `projects_api_url` |
| `/connect` | Consent page behind normal login (hosted Core or self-hosted local identity): org/project picker, scope display, revoke link |
| `/authorize`, `/token` | RFC 6749 auth code (mandatory PKCE `S256`), `refresh_token`, and `device_code` grants |
| `/device`, `/connect/device` | RFC 8628 device authorization endpoint and approval landing page |
| `/connect/revoke` | Active device listing and revocation invalidating refresh tokens on next use |

Both the authorization server (at issue time) and resource server (at use time) must enforce active `876-projects` assignment, organization membership, and app access policies. The same OAuth deployment is designed to back a future hosted HTTP MCP endpoint using identical tokens and entitlements.

{% used-by targets=["quickstart:PROJ/connect-a-harness"] %}
- `eight76 connect` command (`cli/src/integration/connect.ts`).
- Harness hook runner fallback credential reader (`cli/src/integration/hook-run.ts`).
- `eight76 release` credential lookup (`cli/src/release.ts`).
{% /used-by %}

{% source path="cli/src/integration/connect.ts" symbol="commandConnect" role="owner" /%}
{% source path="cli/src/integration/connect-oauth.ts" role="owner" /%}
{% source path="cli/src/integration/credentials.ts" symbol="readConnectAccessToken" role="owner" /%}
{% source path="cli/src/integration/hook-run.ts" role="caller" /%}
