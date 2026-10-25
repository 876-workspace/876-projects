# Agent connect: one browser login for every harness

Status: approved direction; CLI client shipped (`eight76 connect`), server
endpoints pending. See [the OSS coupling audit](../../OSS-COUPLING-AUDIT.md)
for the ownership migration plan this respects.

## Goal

Setup for 876 Projects must be **one browser login, Linear-style**, for any
user — hosted product first, open source later — with **no pasted API keys**.
Today `eight76 login --org` asks for a raw `876_sk_` platform key. `connect`
replaces that UX for interactive use while keeping the key flow as a
fallback for machines without a browser or before the OAuth endpoints ship.

## Flow

```
agent (any harness)
  eight76 connect [--url <origin>] [--device]
        │
        ▼
<origin>/.well-known/oauth-authorization-server   (RFC 8414 discovery)
        │
        ├─ desktop: authorization code + PKCE (RFC 7636, RFC 8252 §7.3)
        │    loopback callback: http://127.0.0.1:<random-port>/callback
        │    browser opens the web app consent page /connect
        │
        └─ headless / --device: device authorization grant (RFC 8628)
             poll the token endpoint with interval / slow_down / expires_in

consent page /connect (web app)
  · user signs in with the normal 876 login (hosted: Core; self-hosted: native)
  · picks organization + project
  · approves scope projects.mcp, projects.sessions, offline_access

token response (authorization + device grants)
  access_token + refresh_token (never a platform key)
  876 extension fields: user_id, organization_id, organization_name,
  project_id, project_key, device_id

eight76 connect
  → writes ~/.config/876/credentials.json (0600, version 2)
  → runs the existing setup for every detected harness (non-interactive)
  → prints the doctor summary
```

## Endpoints (server work)

All under the web/API origin, owned by the **active identity provider** —
Core for the hosted product, the native provider for self-hosted, per
[OSS-COUPLING-AUDIT.md](../../OSS-COUPLING-AUDIT.md) (§ registry, § native
authentication). The CLI never learns which one is behind the origin.

| Endpoint | Notes |
| --- | --- |
| `/.well-known/oauth-authorization-server` | RFC 8414 metadata: `authorization_endpoint`, `token_endpoint`, optional `device_authorization_endpoint`, `client_id` (public native client), `projects_api_url`. |
| `/connect` | Consent page. Dark-launches behind normal login; org + project selection; shows requested scopes; links to revoke. |
| `/authorize`, `/token` | RFC 6749 authorization code + refresh_token + device_code grants. PKCE S256 required. |
| `/device` | RFC 8628 device authorization endpoint (`device_code`, `user_code`, `verification_uri[_complete]`, `interval`, `expires_in`). |
| `/connect/revoke` | RFC 8414-style flow to list active device sessions and revoke; the client presents user_code / device_id. |
| `/connect/device` | Device-flow landing page (shows the user code again, approval or denial). |

**Client registration.** Native public clients are exempt from exact-string
redirect URIs on loopback (RFC 8252 §7.3): a static public `client_id`
(default `projects-cli`, overridable by metadata `client_id`) works on every
device; the CLI binds `127.0.0.1` on a random port per launch. Dynamic
client registration (RFC 7591) can replace the static id later without CLI
changes, since the id is always read from metadata.

**Authorization server extensions.** Token responses carry the consent
context (`organization_id`, `project_key`, …). This is an 876 extension
documented here; when absent the CLI proceeds without defaults and hooks
fall back to `PROJECTS_PROJECT_KEY` / `PROJECTS_PROJECT_ID`.

**Entitlement checking.** App entitlement and membership are verified at
**issue time and use time** by the authorization server and resource server
respectively (same checks as `session-access`): active `876-projects` app
assignment, org membership, and app access policies. Revocation on the web
side invalidates the refresh token at the next use.

## Token model and storage

- **Per-user, per-device access + refresh tokens.** Devices get their own
  grant; `device_id` ties the session to the machine. Access tokens are
  short-lived, scoped to the requested scopes and organization. Platform
  keys (`876_sk_`) are never issued, stored, or read by `connect`.
- **Storage:** `~/.config/876/credentials.json`, mode `0600`, versioned.

```
version 1 (legacy, unchanged readers): flat platform-key shape
version 2: { "version": 2, "connect": { origin, clientId, user, device,
            organization, project, tokenEndpoint, issuedAt, tokens } }
```

Both shapes coexist: `eight76 login` writes version 1; `connect` upgrades
the file to version 2 while **carrying any legacy fields forward verbatim**,
so pre-2.0 readers (MCP config, older CLIs) keep working on migrated
machines. A later `eight76 login` rewrites the file back to version 1 and
drops the connect session.

**Refresh.** `readConnectAccessToken(homeDir)` is the single helper for MCP
and hook credential reads: it loads the session, refreshes against the
cached token endpoint when the access token is expired or near expiry, and
persists rotated tokens (re-ensuring 0600). Hooks consume it through
`createConnectServiceCredential` (`x-876-service-token`); the MCP adapter
should adopt the same helper when hosted endpoints land.

## CLI behavior (`eight76 connect`)

- `--url <origin>`: authorization server origin (default hosting:
  `https://projects.87six.dev`, overridable via `PROJECTS_WEB_URL`).
- `--device`: force the device grant; selected automatically when stdin is
  not a TTY.
- `--json`: machine-readable ConnectSummary.
- Sequence: discovery → login (browser or device) → configure every detected
  harness via the existing setup layer (`detectTargets` + `setupTarget`,
  non-interactive, no prompts) → doctor summary → exit 0 only when all
  checks pass.
- Discovery or authorization failure exits 1 with a hint to fall back to
  `eight76 login --org`; the key flow remains fully supported.
- `--scope` is not offered: scopes are fixed per version of the skill file.

## Published skill file

The website hands agents a SKILL.md:
[agent-connect-skill.md](../projects/agent-connect-skill.md). Core
instructions: run `npx -y @876/projects@latest connect`, never ask for API
keys, then run `eight76 doctor`. The skill package name must stay in sync
with the published runtime package (`@876/agent-runtime/bin eight76`).

## Later: hosted HTTP MCP endpoint

The same OAuth deployment serves a **hosted HTTP MCP endpoint**: MCP clients
register the remote server with a browser authorization flow (dynamic
client registration + resources URL in the client spec), authorize through
`/connect`, and present the resulting access token as a bearer credential
(`x-876-service-token`). The stdio Projects MCP keeps using the local
connect session. Both transports use one token format and one entitlement
plane; `sync` continues to own harness registration.

## Security notes

- The loopback receiver validates `state` and `error` on the callback and
  accepts exactly one request; the redirect port is never fixed, so no
  other process can pre-bind and capture codes.
- PKCE S256 is mandatory; the verifier is bound to one authorization
  request and one exchange.
- The device grant reveals only a `user_code`; tokens are returned to the
  polled client, and `verification_uri_complete` carries no secret.
- Credentials file is 0600 on every write, including refresh writes.
