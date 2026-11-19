---
title: From, Reply-To, and your business email
summary: How 876 resolves sender display names, From addresses, Reply-To inheritance, support email verification, and managed footers across all three sender kinds.
layer: guides
kind: concept
sources:
  - apps/communications-api/src/modules/senders/senders.resolution.ts
  - apps/communications-api/src/modules/senders/senders.names.ts
  - apps/communications-api/src/modules/senders/senders.reply-to.ts
  - apps/communications-api/src/modules/senders/senders.managed.ts
  - packages/communications/src/resources/senders.ts
replaces:
  - /root/projects/876/apps/docs/src/pages/guides/from-reply-to-and-your-business-email.md
---

# From, Reply-To, and your business email

Organizations can send email through three sender kinds — a managed 876 address, a verified custom domain, or a connected mailbox — and each renders a distinct From identity, Reply-To behavior, and footer to customers.

## Definition

| Aspect | Managed (`managed`) | Your domain (`custom-domain`) | Your mailbox (`linked-mailbox`) |
| --- | --- | --- | --- |
| **From address** | Server-assigned `{slug}@` on 876's platform sending domain (send-only, no MX record). | Verified email address on your organization's domain. | Connected Gmail or Microsoft 365 address, or an allowed SMTP relay address. |
| **Display name** | `"{name} via 876"` resolved from organization name or custom name. `" via 876"` always remains because 876 owns the From domain. | Resolved organization public name (falling back to legal name) or custom name. No `" via 876"` suffix. | Resolved organization public name (falling back to legal name) or custom name. |
| **Reply-To** | Required. Defaults to `organization` (verified support email, else owner's verified email). Cannot be `from`. May use a confirmed `custom` address. | Defaults to `organization`. May use a confirmed `custom` address or `from` (omits Reply-To header so replies go to From). | Defaults to `from` (omits Reply-To header so replies arrive in the mailbox). May be changed to `organization` or a confirmed `custom` address. |
| **Footer** | Always appends a non-removable footer with organization name, optional customer support address line, and `"Sent using 876 Invoice."`. | Optional `"Powered by 876"` branding footer only. | Optional `"Powered by 876"` branding footer only. |

## Invariants

### Sender display name validation

Senders choose `nameSource` as `organization` (reads the organization's public name at send time, falling back to legal name) or `custom` (uses the sender's own name). Every resolved display name must pass these rules on write and again at send time:

- 1 to 64 characters after trimming.
- No `@`, `<`, `>`, `"`, control characters, or URLs.
- The word `"876"` is reserved exclusively for 876's own platform organization.
- Impersonation blocklist words (payment, bank, tax, and platform brands configured on the service) are rejected unless an operator explicitly approves the organization (`senderNamesApproved`).

Invalid names fail with `communications/sender-name-not-allowed` (422; Billing maps this to `billing/email-sender-name-not-allowed`).

### Reply-To resolution and confirmation

Senders set `replyToSource` to `organization`, `custom`, or `from`:

- **`from`** omits the `Reply-To` header and is forbidden for `managed` senders (`communications/invalid-request`). Addresses on 876's platform sending domain are never valid Reply-To addresses.
- **`custom`** activates only after the address is confirmed (automatically if it matches the organization's verified support email, or via a single-use 24-hour confirmation link capped at 5 sends per sender per 24 hours). Confirming uses an interactive confirmation button so automated mail link scanners cannot consume the token. Until confirmed, replies fall back to `organization`.
- **`organization`** uses the organization's verified **support email**, falling back to the organization owner's verified account email (`owner`).

Every sender exposes a computed `resolved` object containing `fromName`, `fromEmail`, `replyTo`, `replyToSource` (`custom`, `support_email`, `owner`, or `none`), and `blockedReason` (`reply-to-required`, `sender-name-not-allowed`, `sending-profile-unavailable`, or `null`).

### Support email vs primary email and public address

- **Support email:** Customer-facing address used for Reply-To and customer documents only once verified (auto-verified if it matches an active member's verified email; otherwise verified via a 24-hour single-use link, up to 5 sends/day). Changing or clearing it resets verification.
- **Primary email:** Administrative contact only. Never published on customer emails or used as Reply-To unless also configured and verified as the support email.
- **Customer-facing support address:** Selected explicitly from the organization's addresses and formatted as `full` or `city_country`. It remains blank until chosen; the organization's registered legal address is not automatically published.
- **Immutable delivery snapshots:** Each sent delivery snapshots `fromName`, `fromEmail`, `replyTo`, and any managed footer at send time. Later profile or sender changes apply only to future sends.

## Relationships

| Concern | Owner | Caching & failure posture |
| --- | --- | --- |
| Public business profile (`support_email`, `support_phone`, public address, public/legal name) | Core Identity (editable by members with `org:update`) | Read by Communications on demand; cached 5 minutes fresh with a 24-hour stale-on-error fallback. If Core stays unreachable past 24 hours, `blockedReason` becomes `sending-profile-unavailable` (503, retryable). |
| Sender configuration (`nameSource`, `replyToSource`, custom Reply-To verification) | 876 Communications (managed in Invoice **Settings > Email > Senders & domains** with `settings.edit`) | Evaluated into `resolved` for every prepare and send call. |
| Composer prompts and inline business-email setup | 876 Invoice | Displays owner-fallback notices, pending-verification resend links, and inline support-email capture when `blockedReason` is `reply-to-required`. |

## Examples

### Managed sender with no support email configured

1. If the organization has no verified support email, Core falls back to the organization owner's verified email (`replyToSource: "owner"`). The Invoice composer displays **"Replies go to you ({email}) · Change"**.
2. If neither a verified support email nor a verified owner email exists (`replyTo: null`, `replyToSource: "none"`), the managed sender carries `blockedReason: "reply-to-required"`.
3. The Invoice composer disables Send and prompts inline (**"Where should customers reply?"** for admins, or **"Ask an admin to add a business email"** for non-admins). Direct send attempts fail with `communications/reply-to-required` (`billing/email-reply-to-required`, HTTP 422).

{% under-the-hood title="Under the hood" targetEntity="service:apps/communications-api" %}
Core serves `GET /organizations/:id/sending-profile` exclusively to `876-communications`. Communications resolves display names, Reply-To inheritance, confirmation links (`/reply-to/confirm`), and managed footers in `apps/communications-api/src/modules/senders/`.

{% source path="apps/communications-api/src/modules/senders/senders.resolution.ts" role="owner" /%}
{% source path="apps/communications-api/src/modules/senders/senders.names.ts" role="enforcer" /%}
{% source path="apps/communications-api/src/modules/senders/senders.reply-to.ts" role="owner" /%}
{% source path="apps/communications-api/src/modules/senders/senders.managed.ts" role="owner" /%}
{% decision id="D21" plan="communications-documents" summary="Core owns verified public support email and customer-facing address separate from legal/administrative details" status="accepted" /%}
{% decision id="D22" plan="communications-documents" summary="Resolved sender identity, display name rules, Reply-To inheritance, and non-removable managed footer" status="accepted" /%}
{% /under-the-hood %}
