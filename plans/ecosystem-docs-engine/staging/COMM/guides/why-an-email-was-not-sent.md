---
title: Why an email was not sent
summary: Sender identity checks, ordered pre-submission safety gates, warm-up daily limits, bounce/complaint circuit breakers, and idempotent replay behavior.
layer: guides
kind: concept
sources:
  - apps/communications-api/src/modules/deliveries/deliveries.service.ts
  - apps/communications-api/src/modules/sending-state/breaker.ts
  - apps/communications-api/src/modules/sending-state/sending-state.service.ts
  - packages/communications/src/resources/deliveries.ts
replaces:
  - /root/projects/876/apps/docs/src/pages/guides/why-an-email-was-not-sent.md
---

# Why an email was not sent

Every email send passes through two checkpoints: **sender and identity checks** (which fail before a delivery record exists) and **ordered pre-submission safety gates** (which record a `blocked` or `suppressed` delivery so an idempotent replay can re-check them). Use delivery preflight to inspect active gates without writing any record.

## Definition

### Stage 1: Sender and identity checks (no delivery row written)

Before queuing a delivery, Communications confirms that the sender is active (`communications/sender-not-found`), that any `custom-domain` sender's domain is `verified` (`communications/sender-domain-not-verified`), and that the resolved sender identity can legally send:

- **Missing Reply-To (`communications/reply-to-required`, HTTP 422):** A `managed` sender has no verified support email or owner email (`blockedReason: "reply-to-required"`). Billing maps this to `billing/email-reply-to-required` and the Invoice composer prompts inline for a reply email.
- **Disallowed sender name (`communications/sender-name-not-allowed`, HTTP 422):** The display name breaks length/character rules, uses `"876"` outside the platform organization, or matches a protected brand word without operator approval (`senderNamesApproved`). Billing maps this to `billing/email-sender-name-not-allowed`.
- **Sending profile unavailable (`communications/sending-profile-unavailable`, HTTP 503, retryable):** The sender needs the organization's public profile from Core and Core has been unreachable past the 24-hour stale cache window.

Fix the sender or organization profile (or request operator sender-name approval) and retry.

### Stage 2: Pre-submission safety gates (in order)

Once a delivery row is created for a provider-account send, gates run in strict order:

1. **Platform kill switch:** Global sending disable stops every provider-account send (`503 communications/sending-disabled`).
2. **Organization pause:** An operator pause, the automated bounce/complaint breaker, or a provider `tenant-paused` event pauses the organization (`409 communications/sending-paused`; Billing `billing/email-sending-paused`). Only an operator can resume sending.
3. **Capability gate:** Enforces `customDomains` for `custom-domain` senders and `connectedMailboxes` for mailbox or relay senders (`403 communications/capability-not-enabled`).
4. **UTC daily warm-up cap:** Provider-account sends count against a UTC daily cap unless overridden by an operator:
   - Days 1 to 7 after the organization's first provider-account send: **50/day**.
   - Days 8 to 30: **200/day**.
   - Day 31 onward: **2,000/day**.
   Caps are re-checked under a row lock when claiming submission (`429 communications/daily-limit-reached`; Billing `billing/email-daily-limit-reached`).
5. **Do-not-send suppression list:** Suppressed addresses are stripped across `to`, `cc`, and `bcc`. If no `to` recipient remains, the delivery is recorded as `suppressed` (`422 communications/recipient-suppressed`; Billing `billing/email-recipients-suppressed`). Shared platform provider accounts check platform-wide and organization suppressions; organization-owned provider accounts and connected mailboxes/relays check organization suppressions only.

## Invariants

### Automated bounce and complaint circuit breaker

After any bounce or complaint webhook on 876's shared provider accounts, Communications evaluates the circuit breaker and pauses the organization if **any** threshold is reached:

| Window | Threshold | Minimum sends |
| --- | --- | --- |
| Rolling 24 hours | `>= 3` complaints | — |
| Rolling 24 hours | `>= 10` hard bounces | — |
| Trailing 7 days | `>= 0.04%` complaint rate | `>= 500` sends |
| Trailing 7 days | `>= 2%` bounce rate | `>= 50` sends |

A provider `tenant-paused` event also pauses the organization (`reasonCode: "provider-reputation"`). Webhooks on an organization's own Resend or Amazon SES provider account do not trigger this shared breaker. Only an operator can resume a paused organization with an actor ID and reason.

### Mailbox and SMTP relay gates

Connected mailboxes and relays check only `connectedMailboxes`, organization-scoped suppressions, connection health (`communications/transport-disabled`, `communications/connection-needs-reconnect`), and per-connection per-minute and daily limits (`429 communications/connection-rate-limited`). They bypass the shared kill switch, organization pause, warm-up caps, and shared circuit breaker.

If a mailbox call finishes ambiguously, the delivery becomes `submission-unknown` (retaining its usage count); retrying it returns `409 communications/delivery-status-unknown` so it never double-sends automatically.

### Idempotency and replay

Every delivery carries an idempotency key (`idempotencyKey` in the Communications request body; `Idempotency-Key` header on Billing document sends):

- The request hash covers caller input (recipients, subject, body, attachments), sender ID/address, and transport — **not** the resolved display name, Reply-To, or managed footer — so replaying after an organization profile rename safely returns the original snapshotted delivery.
- Reusing an idempotency key with a different request payload fails with `409 communications/idempotency-conflict`.
- Replaying the same key against a blocked or suppressed delivery re-evaluates the pre-submission gates so fixing the underlying block lets the same key succeed.

## Relationships

| Gate / Mechanism | Applies to shared provider accounts | Applies to org's own Resend/SES | Applies to Gmail / M365 / SMTP relay |
| --- | --- | --- | --- |
| Sender identity & Reply-To rules | Yes | Yes | Yes |
| Platform kill switch & org pause | Yes | Yes | No |
| UTC warm-up daily cap | Yes | Yes | No (uses per-mailbox limits) |
| Platform-wide suppressions | Yes | No (org suppressions only) | No (org suppressions only) |
| Shared bounce/complaint breaker | Yes | No | No |

## Examples

### Recovering from a daily limit or organization pause

1. Run preflight to confirm whether the block is `daily-limit-reached`, `sending-paused`, or `recipient-suppressed`.
2. For a daily cap hit, wait for the UTC midnight reset or request an operator daily-cap override in Console.
3. For an automated breaker pause, investigate bounced addresses and spam complaints, remove invalid recipients, and have an operator resume sending in Console with a documented reason.
4. Replay the blocked send with its original idempotency key to re-run pre-submission checks.

{% under-the-hood title="Under the hood" targetEntity="service:apps/communications-api" %}
Pre-submission gate ordering lives in `apps/communications-api/src/modules/deliveries/deliveries.service.ts` and automated breaker thresholds live in `apps/communications-api/src/modules/sending-state/breaker.ts`. Operator resume requires `POST /v1/organizations/:organizationId/email/sending-state/resume` with `reason` and `x-actor-id`.

{% source path="apps/communications-api/src/modules/deliveries/deliveries.service.ts" role="enforcer" /%}
{% source path="apps/communications-api/src/modules/sending-state/breaker.ts" role="enforcer" /%}
{% source path="apps/communications-api/src/modules/sending-state/sending-state.service.ts" role="owner" /%}
{% source path="packages/communications/src/resources/deliveries.ts" role="caller" /%}
{% decision id="D06" plan="communications-documents" summary="Ordered pre-submission safety gates, UTC warm-up caps, and automated bounce/complaint breaker" status="accepted" /%}
{% /under-the-hood %}
