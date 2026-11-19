---
title: Twilio activation runbook
summary: Staged per-channel activation, Vercel environment variables, cost controls, and rollback steps for Twilio in Core API.
layer: operations
kind: runbook
sources:
  - apps/api/src/config/index.ts
  - apps/api/src/services/communications.ts
  - apps/api/src/modules/communications/communications.routes.ts
  - apps/api/src/modules/twilio-webhooks/twilio-webhooks.routes.ts
  - apps/api/vercel.json
replaces:
  - /root/projects/876/docs/twilio-activation.md
---

# Twilio activation runbook

**Owner:** Core API (`apps/api`).

Every Twilio capability in Core API ships disabled by default. Enable channels one at a time in production after validating each channel against an internal allowlisted test number.

## Trigger / Deploy

Core API deploys to **Vercel** (`apps/api/vercel.json`). Configure all Twilio environment variables in the Vercel project settings for `apps/api` (never commit secrets; local development uses gitignored `.env.development.local`).

### Environment variables (`apps/api/src/config/index.ts`)

| Variable | Secret? | Default | Purpose |
| --- | --- | --- | --- |
| `TWILIO_MODE` | No | `disabled` | Runtime mode: `disabled`, `fake`, or `live`. Must be `live` for any channel to execute; `live` with missing required credentials degrades safely to `disabled` at startup. |
| `TWILIO_ACCOUNT_SID` | Yes | `""` | Twilio account identifier. |
| `TWILIO_API_KEY` | Yes | `""` | REST API key SID (preferred over auth token for API calls). |
| `TWILIO_API_KEY_SECRET` | Yes | `""` | REST API key secret. |
| `TWILIO_AUTH_TOKEN` | Yes | `""` | Master account credential; required only for webhook signature verification and signed voice-template URLs. |
| `TWILIO_VERIFY_SERVICE_SID` | Yes | `""` | Twilio Verify service identifier (`VA...`). |
| `TWILIO_MESSAGING_SERVICE_SID` | Yes | `""` | Twilio Messaging service identifier. |
| `TWILIO_VOICE_FROM_NUMBER` | No | `""` | Verified outbound voice caller ID. |
| `TWILIO_WHATSAPP_FROM` | No | `""` | Verified WhatsApp sender identifier. |
| `TWILIO_WHATSAPP_CONTENT_SID` | No | `""` | Default approved WhatsApp content template SID. |
| `TWILIO_WEBHOOK_BASE_URL` | No | `""` | Public Core API base URL against which Twilio webhook signatures are validated. |
| `TWILIO_LOOKUP_ENABLED` | No | `false` | Enables phone number lookup validation and formatting. |
| `TWILIO_LOOKUP_LINE_TYPE_ENABLED` | No | `false` | Enables paid carrier/line-type lookup package (billed per lookup). |
| `TWILIO_LOOKUP_CACHE_TTL_SECONDS` | No | `2592000` | Lookup cache TTL in seconds (30 days default) to avoid repeat billing. |
| `TWILIO_VERIFY_SMS_ENABLED` | No | `false` | Enables SMS OTP verification channel. |
| `TWILIO_VERIFY_CALL_ENABLED` | No | `false` | Enables voice-call OTP verification channel. |
| `TWILIO_VERIFY_WHATSAPP_ENABLED` | No | `false` | Enables WhatsApp OTP verification channel. |
| `TWILIO_SMS_ENABLED` | No | `false` | Enables transactional SMS sends. |
| `TWILIO_WHATSAPP_ENABLED` | No | `false` | Enables transactional WhatsApp sends. |
| `TWILIO_VOICE_ENABLED` | No | `false` | Enables outbound voice calls. |

### Staged activation sequence

Complete Twilio console setup first (Verify Service `VA...`, Messaging Service with sender pool, verified WhatsApp sender + approved templates, verified voice caller ID, webhook URLs pointed at `TWILIO_WEBHOOK_BASE_URL`), then activate channels strictly one at a time, redeploying and verifying against an internal number after each step:

1. `TWILIO_LOOKUP_ENABLED` (Lookup)
2. `TWILIO_VERIFY_SMS_ENABLED` (SMS Verify)
3. `TWILIO_VERIFY_CALL_ENABLED` (Voice Verify)
4. `TWILIO_VERIFY_WHATSAPP_ENABLED` (WhatsApp Verify)
5. `TWILIO_SMS_ENABLED` (Transactional SMS)
6. `TWILIO_WHATSAPP_ENABLED` (WhatsApp templates)
7. `TWILIO_VOICE_ENABLED` (Outbound voice)
8. Inbound Twilio webhooks

## Health & Dependencies

| Dependency | Failure impact | Notes |
| --- | --- | --- |
| Twilio REST / Verify APIs | OTP sends, lookups, or outbound messages fail for the affected channel. | Startup never crashes when credentials are missing; `live` falls back to `disabled`. |
| `TWILIO_WEBHOOK_BASE_URL` | Webhook signature validation rejects legitimate Twilio callbacks (`403`). | Must exactly match the public HTTPS origin configured in Twilio Console. |
| `TWILIO_AUTH_TOKEN` | Master credential with full account/spending authority. | Restrict usage to webhook validation and signed voice URLs; use `TWILIO_API_KEY` + `TWILIO_API_KEY_SECRET` for REST calls. |

## Roll back & Recovery

{% steps variant="numbered" %}
{% step title="Halt a single channel or all channels" scope="operator" destructive=true %}
Set the failing channel's `TWILIO_*_ENABLED` flag to `false` in Vercel environment variables and redeploy `apps/api`. To stop every Twilio operation immediately, set `TWILIO_MODE=disabled` and redeploy.
{% /step %}

{% step title="Rotate compromised credentials" scope="operator" destructive=true %}
If any Twilio secret is suspected compromised, revoke and rotate it in the Twilio Console, update the corresponding Vercel environment variable, and redeploy `apps/api`.
{% /step %}
{% /steps %}

Disabling a flag blocks all new requests immediately but does not cancel messages or calls already accepted by Twilio.

## Limits & Alerts

{% callout type="warning" title="Cost controls and unbuilt rate limits" %}
- Set a Twilio billing budget alert before enabling any live channel.
- Leave `TWILIO_LOOKUP_LINE_TYPE_ENABLED=false` unless carrier/line-type metadata is explicitly needed (billed per lookup; cached for `TWILIO_LOOKUP_CACHE_TTL_SECONDS`).
- Per-user and per-number 24-hour caps and resend cooldowns protect **verification sends only**. Admin-only transactional SMS, WhatsApp, and outbound voice endpoints are idempotency-scoped but are **not yet rate limited** — add per-app/per-org/per-IP limits before enabling broad transactional traffic.
- Destination-country allowlists are **not implemented in Core**; enforce Geo Permissions inside the Twilio Console before going live.
{% /callout %}

## Known failures

| Symptom | Cause | Mitigation |
| --- | --- | --- |
| Channel appears inactive despite `TWILIO_MODE=live` | One or more required secrets (`TWILIO_ACCOUNT_SID`, `TWILIO_API_KEY`, `TWILIO_API_KEY_SECRET`, or channel service SID) are empty, causing startup config to treat Twilio as disabled. | Verify all required secrets are populated for the target Vercel environment and redeploy. |
| Inbound webhooks fail signature validation | `TWILIO_WEBHOOK_BASE_URL` or `TWILIO_AUTH_TOKEN` does not match the public URL or active token in Twilio Console. | Align `TWILIO_WEBHOOK_BASE_URL` (no trailing slash mismatch) and `TWILIO_AUTH_TOKEN`, then redeploy. |

## Settings & Sources

{% source path="apps/api/src/config/index.ts" role="owner" /%}
{% source path="apps/api/src/services/communications.ts" role="owner" /%}
{% source path="apps/api/src/modules/communications/communications.routes.ts" role="owner" /%}
{% source path="apps/api/src/modules/twilio-webhooks/twilio-webhooks.routes.ts" role="enforcer" /%}
{% source path="apps/api/vercel.json" role="owner" /%}
