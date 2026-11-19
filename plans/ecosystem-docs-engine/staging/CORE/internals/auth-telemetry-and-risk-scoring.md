---
title: Auth device telemetry, trust boundary, and risk scoring
summary: Server-minted device key cookies, edge geo/IP trust boundaries, pure risk scoring, failure isolation, and session self-service endpoints in Core API.
layer: internals
kind: architecture
sources:
  - apps/api/src/services/auth-telemetry.ts
  - apps/api/src/platform/risk.ts
  - apps/api/prisma/schema/auth-attempt.prisma
  - apps/api/prisma/schema/user-device.prisma
  - apps/api/prisma/schema/session.prisma
  - apps/api/src/modules/auth/auth.routes.ts
  - apps/api/src/modules/auth-attempts/auth-attempts.routes.ts
  - apps/api/src/modules/devices/devices.routes.ts
  - apps/api/src/modules/sessions/sessions.routes.ts
replaces:
  - /root/projects/876/docs/auth-telemetry.md
---

# Auth device telemetry, trust boundary, and risk scoring

Core `apps/api` records authentication attempts, device profiles, and session telemetry for every auth flow across 876 applications without letting telemetry failures block sign-ins.

## Capture pipeline and trust boundary

Device identification uses a server-minted HttpOnly device cookie (`DEVICE_COOKIE_NAME` from `@876/core/fetch/bridge`), hashed via `hashDeviceKey` (`apps/api/src/platform/session.ts`), paired with HTTP `User-Agent` parsing refined by Client Hints (`parseUserAgent` and `refineWithClientHints` in `apps/api/src/platform/user-agent.ts`) rather than browser fingerprinting.

{% rule id="core-auth-telemetry-trust-boundary" name="Forwarded geo/IP headers require a validated app API key" status="specified" %}
`resolveRequestContext` trusts forwarded `x-876-*` client IP and geo headers only when the request carries a validated app API key (`trusted: true`). Otherwise it reads Core's own configured edge-provider headers (`trusted: false`) and never falls back to socket addresses or `x-forwarded-for`.
{% source path="apps/api/src/services/auth-telemetry.ts" symbol="resolveRequestContext" line=84 role="enforcer" /%}
{% /rule %}

## Core telemetry tables

- **`auth_attempts`** (`apps/api/prisma/schema/auth-attempt.prisma`): Records `event`, `outcome`, `failure_code`, `identifier`, `user_id`, `app_id`, `session_id`, `realm`, `auth_method`, `device_id`, `device_key_hash`, `edge_provider`, `context_trusted`, IP and geo metadata (`ip_address`, `ip_country_code`, `ip_region_code`, `ip_region`, `ip_city`, `ip_postal_code`, `ip_timezone`, text-stored `ip_latitude`/`ip_longitude`, `ip_asn`, `ip_as_organization`), parsed `user_agent` / device / OS / browser / `is_bot`, `risk_score`, `risk_reasons`, and `request_id`.
- **`user_devices`** (`apps/api/prisma/schema/user-device.prisma`): Tracks per-user devices (`device_type`, brand/model/OS/browser, `is_bot`, `label`, `trusted`/`trusted_at`/`trusted_by`, `blocked_at`/`blocked_by`/`block_reason`, `first_seen_at`, `last_seen_at`, `last_ip`, `last_country_code`, `sign_in_count`). Only succeeded `sign-in` and `sign-up` events increment `sign_in_count` (`countsAsDeviceSignIn`).
- **`sessions`** (`apps/api/prisma/schema/session.prisma`): Stamps `device_id`, `kind`, `realm`, `auth_method`, `ip_country_code`, `ip_region_code`, `ip_region`, `ip_city`, `ip_timezone`, `ip_asn`, `ip_as_organization`, `idle_timeout_seconds` (default 30 days / `2592000`), `authenticated_at`, `stepped_up_at`, `last_seen_at`, `revoked_at`, `revoked_by`, and `revoked_reason`.

## Risk scoring (`apps/api/src/platform/risk.ts`)

`assessRisk` is pure, deterministic, and synchronous (zero I/O). Failure bursts are measured over `RISK_WINDOW_SECONDS = 900` (15 minutes), and scores clamp to `MAX_SCORE = 100`.

| Signal | Constant | Points | Threshold / rule |
| --- | --- | ---: | --- |
| New device for this user | `NEW_DEVICE_POINTS` | 15 | First time seeing device for user |
| New country for this user | `NEW_COUNTRY_POINTS` | 20 | Country not previously seen for user |
| Bot user agent | `BOT_POINTS` | 30 | `isBot === true` |
| Untrusted request context | `UNTRUSTED_CONTEXT_POINTS` | 10 | `contextTrusted === false` |
| Identifier failure burst | `IDENTIFIER_BURST_POINTS` | 20 | `>= 3` failures in 15 min (`IDENTIFIER_BURST_THRESHOLD`) |
| IP failure burst | `IP_BURST_POINTS` | 25 | `>= 10` failures in 15 min (`IP_BURST_THRESHOLD`) |
| Shared device | `SHARED_DEVICE_POINTS` | 25 | `>= 3` distinct users (`SHARED_DEVICE_THRESHOLD`) |
| Impossible travel | `IMPOSSIBLE_TRAVEL_POINTS` | 35 | Implied Haversine speed `> 800 km/h` (`IMPOSSIBLE_TRAVEL_KMH`; zero minutes with distance > 0 counts as infinite speed) |

**Observation-only by default:** `AUTH_RISK_BLOCK_THRESHOLD` defaults to `0`. Blocking remains disabled while `threshold <= 0`; scores and reason arrays are recorded on `auth_attempts` and displayed in Console.

## Failure isolation vs blocked-device enforcement

- **Recording (`AuthTelemetryService.record`):** Wrapped in a top-level `try/catch`; any database or telemetry failure logs a warning and returns `{ id: null, deviceId: null }` so sign-ins are never degraded.
- **Blocked device lookup (`AuthTelemetryService.findDevice`):** Deliberately **not** failure-isolated because `establishSession` uses it to refuse a blocked device; enforcement must fail closed if the database check fails.
- **Observability & privacy:** Each `sign-in` or `sign-up` attempt writes a boolean-only `auth.capture` log line (`has_ip`, `has_country`, `has_city`, `has_device`, `has_method`, `has_hints` — never PII), and every recorded attempt fires an isolated PostHog `auth_attempt` event that omits the raw IP and submitted identifier, passes `$geoip_disable: true`, and replaces the IP with a 16-character salted SHA-256 `ip_hash` (`IDENTIFICATION_HASH_PEPPER || '876'`). Latitude and longitude stay stored as strings to avoid floating-point distortion.

## HTTP surfaces

- **Session self-service (`apps/api/src/modules/auth/auth.routes.ts`):** `GET /auth/me/devices`, `GET /auth/me/sessions`, and `DELETE /auth/me/sessions/:session_id`. Responses deliberately omit raw IP addresses and cross-account device hashes so any product app can render an account-security screen without admin privileges.
- **Admin telemetry & session management:** Mounted under `apps/api/src/modules/devices`, `auth-attempts`, and `sessions` (`/devices`, `/auth-attempts`, `/sessions`, and `/users/:user_id/{devices,auth-attempts,sessions}`). In Console, user devices appear on `/users/[username]/security`, while `/security` lists cross-account sign-ins and sessions.

## Used by

{% used-by targets=["operation:CORE/edge-provider-configuration", "operation:CORE/workos-identity-sync"] %}
- Core authentication flows (`apps/api/src/modules/auth/`), session freshness checks, and Console security views.
- Account self-service security endpoints (`/auth/me/devices`, `/auth/me/sessions`).
{% /used-by %}

## Implementation and decisions

{% source path="apps/api/src/services/auth-telemetry.ts" symbol="AuthTelemetryService" role="owner" /%}
{% source path="apps/api/src/platform/risk.ts" symbol="assessRisk" role="owner" /%}
{% source path="apps/api/prisma/schema/auth-attempt.prisma" symbol="AuthAttempt" role="owner" /%}
{% source path="apps/api/prisma/schema/user-device.prisma" symbol="UserDevice" role="owner" /%}
{% source path="apps/api/prisma/schema/session.prisma" symbol="Session" role="owner" /%}
{% source path="apps/api/src/modules/auth/auth.routes.ts" role="enforcer" /%}
