---
title: Delivery statuses explained
summary: Email delivery lifecycle statuses, user-facing labels across provider accounts and connected mailboxes, immutability, and Billing document timeline mapping.
layer: guides
kind: concept
sources:
  - apps/communications-api/src/modules/deliveries/deliveries.service.ts
  - apps/communications-api/src/modules/deliveries/deliveries.webhook.ts
  - apps/communications-api/src/modules/owner-events/owner-events.service.ts
  - apps/billing-api/src/modules/document-deliveries/provider-status.ts
replaces:
  - /root/projects/876/apps/docs/src/pages/guides/delivery-statuses.md
---

# Delivery statuses explained

876 Communications owns email delivery status while 876 Billing owns document facts. Knowing how statuses map across managed provider accounts, connected mailboxes, and document timelines prevents misleading delivery claims.

## Definition

Every outbound email maps to a canonical Communications delivery status and a user-facing product label:

| Status | Product label | Meaning shown to users |
| --- | --- | --- |
| `queued`, `submitting` | Sending | Queued or in flight to the email transport. |
| `sent` (provider account) | Sent | Accepted by the email service. |
| `accepted` (mailbox or relay) | Sent from `{mailbox}` | Sent from your connected mailbox. Delivery cannot be confirmed. |
| `delivered` | Delivered | Delivered to the recipient's mail server. |
| `opened`, `clicked` | Delivered | Open and click tracking are disabled; even if a provider emits these events, the UI still shows Delivered. |
| `bounced` | Bounced | The recipient address rejected the message. |
| `complained` | Marked as spam | The recipient marked the message as spam. |
| `failed` | Failed | Submission or delivery failed. |
| `submission-unknown` | Status unknown | The mailbox call did not return a clear accept or reject. Check the mailbox's Sent folder before sending again. |
| `suppressed` | Not sent | Every recipient is on the do-not-send list. |
| `blocked` | Not sent | A pre-submission safety gate stopped the send before submission. |

## Invariants

- **"Viewed" is a document fact, not an email open:** When 876 Invoice shows a document as **Viewed**, the customer opened the shared document link. Email open and click tracking stay off.
- **Mailbox ceiling is `accepted`:** Connected Gmail, Microsoft 365, and SMTP relay sends never report **Delivered** because external mail servers do not send delivery webhooks back to 876.
- **`submission-unknown` never retries automatically:** Ambiguous mailbox outcomes stay at `submission-unknown` so customers are never accidentally emailed twice.
- **Immutable delivery snapshots:** Once created, a delivery row freezes `fromName`, `fromEmail`, `replyTo`, recipients, subject, rendered body (including any managed footer), and attachment metadata. Later edits to templates, senders, or organization profiles never change past records, even on idempotent replay.
- **Monotonic webhook progression:** Provider webhooks advance delivery status forward only. Late events never roll a terminal status (`bounced`, `complained`, `failed`) backward or regress `delivered` back to `sent`.
- **Minimal owner relay:** Communications notifies owning services (such as Billing) with delivery IDs and status only — never recipient addresses or email bodies.

## Relationships

| Surface | Owns | Badges / output |
| --- | --- | --- |
| **876 Communications** | Delivery rows, provider webhook ingest, owner-event outbox. | Canonical delivery statuses (`queued` through `delivered`, `bounced`, `complained`, `failed`, `submission-unknown`, `suppressed`, `blocked`). |
| **876 Billing** | Document delivery facts and share-link views. | Document badges (`Scheduled`, `Sent`, `Viewed`, `Delivery problem`) and the document activity timeline. |

## Examples

### Provider account vs connected mailbox lifecycle

- **Managed or custom-domain send:** `queued` -> `submitting` -> `sent` -> `delivered` (or `bounced` / `complained` / `failed` via provider webhook). In local development, the capture provider emits synthetic webhook events through the exact same ingest path.
- **Connected mailbox or SMTP relay send:** `queued` -> `submitting` -> `accepted` (or `failed` / `submission-unknown`).

{% under-the-hood title="Under the hood" targetEntity="service:apps/communications-api" %}
Webhook status transitions live in `apps/communications-api/src/modules/deliveries/deliveries.webhook.ts`. Owner status relays are queued in `apps/communications-api/src/modules/owner-events/` and delivered to Billing's `/internal/communications/delivery-events` endpoint (`apps/billing-api/src/modules/document-deliveries/provider-status.ts`).

{% source path="apps/communications-api/src/modules/deliveries/deliveries.service.ts" role="owner" /%}
{% source path="apps/communications-api/src/modules/deliveries/deliveries.webhook.ts" role="enforcer" /%}
{% source path="apps/communications-api/src/modules/owner-events/owner-events.service.ts" role="owner" /%}
{% source path="apps/billing-api/src/modules/document-deliveries/provider-status.ts" role="caller" /%}
{% decision id="D07" plan="communications-documents" summary="Immutable delivery snapshots, monotonic status progression, no open tracking, and mailbox accepted ceiling" status="accepted" /%}
{% /under-the-hood %}
