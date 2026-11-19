---
title: Verify a sending domain (SPF and DKIM)
summary: Register a custom sending domain, publish required SPF and DKIM DNS records, verify status, and remove the managed sending label and footer.
layer: guides
kind: how-to
sources:
  - apps/communications-api/src/modules/domains/domains.routes.ts
  - apps/communications-api/src/modules/domains/domains.service.ts
  - packages/communications/src/resources/domains.ts
replaces:
  - /root/projects/876/apps/docs/src/pages/guides/verify-a-sending-domain.md
---

# Verify a sending domain (SPF and DKIM)

A custom-domain sender can send mail only after its domain reaches `verified` status. Managed addresses on 876's platform sending domain do not require domain verification, and connected mailboxes or SMTP relays do not use custom sending domains.

## Before you begin

- Have access to your domain's DNS hosting provider so you can add `TXT` and `CNAME` records.
- Have **Settings > Email > Senders & domains** permissions in 876 Invoice (or a Communications service client with `communications.platform.manage`).

## Steps

{% steps variant="numbered" %}
{% step title="Register the domain" scope="server" %}
Open **Settings > Email > Senders & domains** and add your domain (or call the domain creation endpoint).

Communications registers the domain on 876's managed sending provider account by default and returns an `email_domain` object containing a `records` list. Each record includes `name`, `type`, `value`, and optional `purpose` (such as SPF or DKIM), `status`, `ttl`, and `priority`.

An operator or an organization with its own connected Resend or Amazon SES account may pass an explicit `providerAccountId`.
{% /step %}
{% step title="Publish every returned DNS record" scope="operator" %}
Add every record from `records` at your DNS host:
- Multiple records may share the same DNS host name.
- Copy each `value` verbatim — publishing a hand-written SPF or DKIM record with a different value will not pass verification.
- Treat `ttl` as a recommendation when provided.
- **SPF** (`TXT`) authorizes the mail provider to send on behalf of your domain; **DKIM** (`TXT` or `CNAME`) cryptographically signs outbound messages.
{% /step %}
{% step title="Trigger verification and check status" scope="server" %}
Click **Verify** (or call the domain verify action) to instruct the email provider to inspect DNS and reload the domain status. Use **Refresh** to reload current provider state without triggering a new verification check.

Domain status progresses through `not-started`, `pending`, `partially-verified`, `partially-failed`, `verified`, and `failed`. When the provider confirms all required records, status becomes `verified` and `verifiedAt` is recorded.
{% /step %}
{% step title="Create a custom-domain sender" scope="server" %}
Once the domain is `verified`, create a `custom-domain` sender whose email address matches the verified domain name.
{% /step %}
{% /steps %}

## What happens next

Sending from a verified custom-domain sender removes both the `" via 876"` display-name suffix and the non-removable `"Sent using 876 Invoice."` managed footer.

If you later remove the domain, Communications deletes it from the provider and soft-deletes it internally. Existing senders on that domain stop sending while historical deliveries remain intact.

## When something goes wrong

| Problem | Cause | Fix |
| --- | --- | --- |
| Domain remains `pending` or `partially-verified` | DNS propagation is incomplete or one record value does not match exactly. | Wait for DNS TTL propagation, confirm every record matches verbatim, and trigger verify again. |
| Creating or sending from a sender fails with `communications/sender-domain-not-verified` | Domain has not reached `verified` status yet, or was deleted. | Complete DNS verification before using a `custom-domain` sender. |
| Sender address rejected for domain | Sender email domain does not match the registered `email_domain` name. | Use an address on the exact verified domain. |

{% under-the-hood title="Under the hood" targetEntity="service:apps/communications-api" %}
Domain registration, provider DNS record sync, verification triggers, and soft deletion live in `apps/communications-api/src/modules/domains/` and are exposed through `packages/communications/src/resources/domains.ts` and `packages/invoice/src/session/resources/email-domains.ts`.

{% source path="apps/communications-api/src/modules/domains/domains.service.ts" role="owner" /%}
{% source path="apps/communications-api/src/modules/domains/domains.routes.ts" role="owner" /%}
{% source path="packages/communications/src/resources/domains.ts" role="caller" /%}
{% /under-the-hood %}
