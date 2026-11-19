---
title: Communications delivery platform architecture
summary: Service boundaries, provider-neutral transports, WorkOS Vault sealing, owner-event relay, sending safety, Vercel cron hosting, and environment configuration for 876 Communications.
layer: internals
kind: architecture
sources:
  - apps/communications-api/prisma/schema/communications.prisma
  - apps/communications-api/vercel.json
  - apps/communications-api/.env.example
  - apps/communications-api/src/modules/deliveries/deliveries.service.ts
  - apps/communications-api/src/modules/owner-events/owner-events.service.ts
  - apps/communications-api/src/modules/sending-state/breaker.ts
  - apps/communications-api/src/modules/senders/senders.resolution.ts
  - apps/communications-api/src/modules/connections/connections.credentials.ts
  - apps/communications-api/contracts/v1/openapi.json
  - packages/communications/src/index.ts
replaces:
  - /root/projects/876/docs/architecture/036-communications-delivery-platform.md
---

# Communications delivery platform architecture

`apps/communications-api` (default port `4050`) is the sole email-sending process across the 876 ecosystem. Billing, Core, Invoice, and Console call it through `@876/communications` without holding external email provider keys.

## Architectural boundaries and authentication

- **Owns:** domains, senders, templates, OAuth mailbox and SMTP relay connections, provider accounts, immutable email deliveries, suppressions, sending state, audit events, usage counters, and owner-event relay outbox (`apps/communications-api/prisma/schema/communications.prisma`).
- **HTTP contract:** `apps/communications-api/contracts/v1/openapi.json` (feeding the Phase 6 `openapi` reference generator).
- **Single-credential auth:** Service routes accept `x-876-api-key` or `x-876-service-token` with scope `communications.platform.manage`. The URL path distinguishes organization-scoped routes from operator routes; operator writes additionally require `x-actor-id` and a `reason`.
- **Console placement:** Operator pause/resume, daily cap overrides, suppressions, protected sender-name approvals (`POST .../sending-state/sender-names/approve` and `revoke`), masked delivery search, provider-account health, metrics (`POST /v1/metrics/query`), and audit reads are Communications routes consumed by Console.

## Transport abstraction and credential security

| Transport | Account / Scope | Safety & Credential Rules |
| --- | --- | --- |
| **Platform account (`platform`)** | 876's own transactional mail (Resend, Amazon SES, or `capture` in dev). | Isolated from tenant reputation; secrets never returned on API reads. |
| **Managed tenant account (`tenant`)** | Default `MANAGED_SENDING_ACCOUNT` for `managed` and shared `custom-domain` sends. | Subject to global kill switch, org pause, UTC warm-up caps (`50` / `200` / `2000`), platform+org suppressions, and shared bounce/complaint breaker. |
| **Org-owned provider account (`org:<id>`)** | Organization's own Resend or Amazon SES credentials. | Subject to global kill switch, org pause, UTC warm-up cap, and org suppressions only; bypasses platform-wide suppressions and the shared bounce/complaint breaker. |
| **Connected mailbox / SMTP relay** | Gmail OAuth, Microsoft 365 OAuth, or public-host SMTP (`465` TLS / `587` STARTTLS). | Checks `connectedMailboxes` capability, org suppressions, connection status, and per-mailbox limits (`EMAIL_MAILBOX_*`); max status `accepted`. |

- **Development capture guard:** Development defaults both `platform` and `tenant` accounts to `capture` (Mailpit at `EMAIL_CAPTURE_SMTP_URL`, default `smtp://127.0.0.1:1025`) and refuses real providers or connected mailboxes unless `EMAIL_ALLOW_REAL_DELIVERY_IN_DEVELOPMENT=true`.
- **Vault sealing:** Production requires `WORKOS_VAULT_ENABLED=true` with `WORKOS_API_KEY` to seal provider and mailbox credentials (refuses to start without it in production); development/tests may use 32-byte base64 `SECURE_FIELD_KEY`.

## Cross-service owner relay and Billing/Storage handoff

{% sequence title="Document email delivery, archival, and status relay" actors=[{id:"invoice",label:"Invoice BFF"},{id:"billing",label:"Billing API"},{id:"comm",label:"Communications API"},{id:"core",label:"Core API"},{id:"storage",label:"Storage API"}] %}
{% sequence-step from="invoice" to="billing" label="Send document email (Idempotency-Key)" sync=true /%}
{% sequence-step from="billing" to="comm" label="Create delivery (idempotencyKey)" sync=true /%}
{% sequence-step from="comm" to="core" label="GET /organizations/:id/sending-profile (cached 5m / 24h stale)" sync=true /%}
{% sequence-step from="billing" to="storage" label="Async document.archive job -> billing.issuedDocument (quota-exempt, 2557d)" sync=false /%}
{% sequence-step from="comm" to="billing" label="POST /internal/communications/delivery-events (ids + status only)" sync=false /%}
{% /sequence %}

- **Owner-event relay:** Communications delivers minimal status callbacks (`ids` and `status` only — never addresses or bodies) to `EMAIL_OWNER_CALLBACKS` presenting `EMAIL_OWNER_CALLBACK_KEY` as bearer token. The outbox is drained via `GET /internal/owner-events/cron` (`CRON_SECRET`), scheduled daily at `0 5 * * *` in `apps/communications-api/vercel.json`.
- **Billing job integration:** Billing coordinates `subscription.notify` (`subscription-notify:<notificationId>`), `invoice.reminder` (`invoice-reminder:<invoiceId>:<policyRevision>:<offset>`), `payment.receipt-email` (`payment-receipt:<paymentId>`), `invoice.send`, and `document.archive`.
- **Explicitly deferred capabilities:** Open tracking, inbound email parsing, and per-organization sending subdomains are intentionally not built.

## Key environment variables

| Group | Variables |
| --- | --- |
| **Core & DB** | `COMMUNICATIONS_DATABASE_URL`, `COMMUNICATIONS_DIRECT_DATABASE_URL`, `API_URL`, `API_876_SECRET_KEY`, `IDENTITY_API_TIMEOUT_SECONDS` (5), `PORT` (4050) |
| **Accounts & providers** | `EMAIL_PROVIDER_ACCOUNTS`, `MANAGED_SENDING_ACCOUNT` (`tenant`), `EMAIL_ACCOUNT_<ID>_*` (Resend API key/webhook secret or SES region/keys/config-set/SNS/MAIL FROM), `EMAIL_CAPTURE_SMTP_URL`, `EMAIL_ALLOW_REAL_DELIVERY_IN_DEVELOPMENT` (`false`), `PLATFORM_SENDING_DOMAIN` (`mail.87six.dev`) |
| **Vault & OAuth/SMTP** | `WORKOS_VAULT_ENABLED`, `WORKOS_API_KEY`, `SECURE_FIELD_KEY`, `COMMUNICATIONS_PUBLIC_URL`, `COMMUNICATIONS_OAUTH_RETURN_ORIGINS`, `COMMUNICATIONS_{GOOGLE,MICROSOFT,SMTP_RELAY}_ENABLED`, `{GOOGLE,MICROSOFT}_OAUTH_*`, `EMAIL_MAILBOX_*` |
| **Safety & breaker** | `EMAIL_SENDING_DISABLED`, `EMAIL_BREAKER_WINDOW_DAYS` (7), `EMAIL_BREAKER_BOUNCE_RATE` (0.02), `EMAIL_BREAKER_BOUNCE_MIN_SENDS` (50), `EMAIL_BREAKER_HARD_BOUNCES_24H` (10), `EMAIL_BREAKER_COMPLAINT_RATE` (0.0004), `EMAIL_BREAKER_COMPLAINT_MIN_SENDS` (500), `EMAIL_BREAKER_COMPLAINTS_24H` (3), `EMAIL_CAP_WARMUP_FIRST_WEEK` (50), `EMAIL_CAP_WARMUP_FIRST_MONTH` (200), `EMAIL_CAP_STANDING` (2000) |
| **Sender identity & relay** | `SENDER_NAME_BLOCKLIST`, `PLATFORM_ORGANIZATION_ID`, `PLATFORM_EMAIL_SENDER_ID`, `EMAIL_OWNER_CALLBACKS`, `EMAIL_OWNER_CALLBACK_KEY`, `CRON_SECRET` |

## Used by

{% used-by targets=["quickstart:INV/send-your-first-invoice-email", "how-to:COMM/connect-gmail-or-microsoft-365", "how-to:COMM/verify-a-sending-domain", "concept:COMM/from-reply-to-and-your-business-email", "concept:COMM/delivery-statuses", "concept:COMM/why-an-email-was-not-sent", "feature:COMM/email-templates-and-placeholders"] %}
- Billing document email delivery, payment reminders, scheduled sends, and subscription notifications (`apps/billing-api`).
- 876 Invoice email settings and composer (`apps/invoice`).
- Console operator email management (`apps/console`).
{% /used-by %}

## Implementation and decisions

{% source path="apps/communications-api/prisma/schema/communications.prisma" role="owner" /%}
{% source path="apps/communications-api/vercel.json" role="owner" /%}
{% source path="apps/communications-api/.env.example" role="owner" /%}
{% source path="apps/communications-api/src/modules/deliveries/deliveries.service.ts" role="owner" /%}
{% source path="apps/communications-api/src/modules/owner-events/owner-events.service.ts" role="owner" /%}
{% source path="apps/communications-api/src/modules/sending-state/breaker.ts" role="enforcer" /%}
{% source path="apps/communications-api/src/modules/senders/senders.resolution.ts" role="owner" /%}
{% decision id="ADR-036" summary="Single provider-neutral Communications service with Vault-sealed transports, sending safety, and minimal owner relay" status="accepted" /%}
