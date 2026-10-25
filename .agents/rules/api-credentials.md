# API Credentials & Service Tokens

**Read when:** issuing, rotating, verifying, or using machine credentials.

**Skip when:** the task does not involve issuing, rotating, verifying, or using machine credentials.

Read this before issuing, minting, rotating, or verifying any machine
credential, and before an app or service calls another 876 service without a
signed-in user.

Companion rules: `.agents/rules/access-tiers.md` (which tier a caller holds),
`.agents/rules/platform-services.md` (where a capability lives), and
`.agents/rules/api-backend.md` (route guards and contracts).

## Position

Every machine credential on the platform is a **scoped secret key** issued to
an app (a row in the `apps` table). Core (`@876/api`) is the **issuer**: it
owns keys, scopes, boundaries, and the service tokens minted from them.

The old shared-key model was removed with **no compatibility window**:
`876_app_secret_*` keys, the `x-internal-key` header, `API_INTERNAL_KEY`, and
every per-service `*_INTERNAL_KEY`, `*_SERVICE_KEY(S)`, `*_SCHEDULER_KEY`,
`*_WORKER_KEY`, `DOCUMENTS_API_KEY`, `WIDGETS_SERVICE_KEY`, and
`*_API_876_KEY` variable. Do not reintroduce any of them.

Kept as-is: `CRON_SECRET` / `WORK_CRON_SECRET` (the Vercel cron contract),
`SESSION_COOKIE_SECRET`, and provider secrets.

## Key format

| Prefix          | Where it is used                                |
| --------------- | ----------------------------------------------- |
| `876_sk_live_…` | production only (Vercel production environment) |
| `876_sk_test_…` | previews, development, local                    |

The full shape is `876_sk_<env>_<43 base62 chars><6 checksum chars>`. A key
belongs to an **app**; a headless backend is simply an app with
`app_kind = 'service'`.

The key is stored only as a SHA-256 hash and shown **once** at creation —
there is no "read it again". A lost key is rolled, not recovered. A key may
optionally carry an IP allowlist and an expiry.

## Scopes and boundaries

A key's scopes come from the catalog in `sdk/src/shared/core/access/api-scopes.ts`
(`<service>.<resource>.<action>`, e.g. `billing.invoices.read`,
`crm.service.use`, `core.users.read`, `core.auth.session`).

A key carries exactly **one boundary**:

- `platform` — may act for any organization (Console / platform operators);
- `entitled-organizations` — only organizations with an active subscription to
  the key's app; a token request must name the organization;
- `organization` — one fixed organization.

## How an app authenticates

Each app has exactly one environment variable: **`API_876_SECRET_KEY`**.

- A host builds one lazy `getServiceCredential()` in
  `src/lib/clients/credential.ts`.
- A service builds one in `src/platform/service-credential.ts`.
- SDK server entrypoints require `credential: ServiceCredential`.

Calling **Core** — send the raw key as `X-876-Api-Key`. Core is the issuer, so
it validates the key directly; Core's own outbound calls issue tokens
in-process (no HTTP to itself), and Core's key must have **no IP allowlist**.

Calling **any other service** — the credential exchanges the key at Core
`POST /service-tokens` (`{ audience, organizationId? }`) for a service token,
sent as `X-876-Service-Token`.

`Authorization: Bearer` stays reserved for user access tokens. A request may
carry both (a service call made on behalf of a session).

## Service tokens

A service token is an RS256 JWT with a 5-minute TTL:

| Claim       | Value             |
| ----------- | ----------------- |
| `typ`       | `876-service+jwt` |
| `token_use` | `service`         |
| `iss`       | `urn:876:core`    |
| `aud`       | `876:<service>`   |

Receivers verify it **locally** against Core's JWKS
(`/oauth/.well-known/jwks.json`), then check the required scope and the
organization. Tokens are cached until 60 s before expiry. Revocation (disable,
roll, or revoke) takes effect within the token TTL — up to five minutes.

## Console lifecycle

Console → **Security → API credentials** (permission `console:api-credentials`,
super-admin only) is where a key lives after creation:

- create a key, and edit its scopes;
- **Roll** — issues a new key; the old one expires after 0 / 1 h / 24 h / 7 d;
- disable / enable;
- revoke.

Roll, disable, and revoke additionally require `console:danger-zone`. Every
lifecycle change is audited, and usage is counted per key per day.

## Minting (upstream Core only)

The following command and manifest belong to the monorepo, not this checkout.
Use the authorized Core credential workflow; do not run this from Projects.

```bash
pnpm --filter @876/api credentials:mint --env=production|development \
  [--app=] [--rotate] [--dry-run]
```

Mints each app's `platform credential` key from
`apps/api/scripts/credential-manifest.json` and installs it — into the Vercel
production environment for `--env=production`, or `apps/<dir>/.env` otherwise.
Use `--app` to target one app, `--rotate` to replace an installed key, and
`--dry-run` to see the plan without writing.

## Adding a scope

1. Coordinate the scope with the upstream Core owner in
   `sdk/src/shared/core/access/api-scopes.ts`.
2. Guard the route with it.
3. Grant it to the calling app's key — in Console → Security → API
   credentials, or in the credential manifest.

Never add a shared secret instead of a scope.

## Do not

- Do not introduce a shared internal key, a per-service key family, or any
  credential type beyond `API_876_SECRET_KEY` / `getServiceCredential()`.
- Do not accept `x-internal-key`, `API_INTERNAL_KEY`, or the removed
  per-service variables in new code, and do not add compatibility branches for
  them.
- Do not recognize a service token as a user token or vice versa —
  `Authorization: Bearer` is session-only, `X-876-Service-Token` is
  service-only.
- Do not reuse another app's key, or mint one key for two apps.
- Do not log, print, or expose the raw key; only the hash is knowable after
  creation.
- Do not expect revocation to be instant — it lands within the service-token
  TTL.
