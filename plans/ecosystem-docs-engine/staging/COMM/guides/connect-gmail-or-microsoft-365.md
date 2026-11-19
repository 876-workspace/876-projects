---
title: Connect Gmail, Microsoft 365, or an SMTP relay
summary: Send customer email through your own Gmail, Microsoft 365 mailbox, or custom SMTP relay, with OAuth consent, token sealing, rate limits, and status boundaries.
layer: guides
kind: how-to
sources:
  - apps/communications-api/src/modules/connections/connections.routes.ts
  - apps/communications-api/src/modules/connections/connections.oauth.ts
  - apps/communications-api/src/modules/connections/connections.relays.ts
  - apps/communications-api/src/modules/connections/connections.limits.ts
  - packages/communications/src/resources/connections.ts
replaces:
  - /root/projects/876/apps/docs/src/pages/guides/connect-gmail-or-microsoft-365.md
---

# Connect Gmail, Microsoft 365, or an SMTP relay

A connected mailbox or SMTP relay sends mail directly from your organization's own account. Because delivery completes outside 876's managed mail infrastructure, 876 does not claim final inbox delivery — the strongest recorded status is `accepted` (shown in the product as **Sent from {mailbox}** — *"Sent from your connected mailbox. Delivery can't be confirmed."*).

## Before you begin

- Confirm that the deployment enables the desired transport method (`gmail`, `microsoft`, or `smtp-relay`) by checking available connection methods. In **Settings > Email > Connections**, disabled methods are hidden.
- Ensure the organization has the `connectedMailboxes` capability enabled.
- Connected mailbox and relay sends check `connectedMailboxes` and the organization's own suppression rows only. They do **not** apply the platform kill switch, organization pause, platform-wide suppressions, provider-account warm-up caps, or the shared bounce/complaint breaker.

## Steps

{% tabs syncKey="transport" %}
{% tab label="Gmail or Microsoft 365 (OAuth)" %}
{% steps variant="numbered" %}
{% step title="Start OAuth authorization" scope="server" %}
Open **Settings > Email > Connections** and choose **Connect Gmail** or **Connect Microsoft 365** (or call the Google or Microsoft authorization endpoint with `returnUrl` and optional `senderName` or `connectionId`).

The `returnUrl` must match an origin on the deployment's OAuth return allow-list or the request fails with `communications/return-url-not-allowed`. Authorization state is single-use and expires after 10 minutes (600 seconds). Pass `connectionId` when reconnecting an existing mailbox.
{% /step %}
{% step title="Complete provider consent" scope="client" %}
Redirect the user to the returned `authorizationUrl`. After consent, Google or Microsoft redirects the browser to the public OAuth callback route (which accepts no service credential because the single-use state is the secret).
{% /step %}
{% step title="Verify automatic sender provisioning" scope="server" %}
Communications verifies the required send scope (`communications/oauth-scope-missing` if withheld), seals the refresh token (with WorkOS Vault in production), automatically provisions or returns a `linked-mailbox` sender for the mailbox address, and redirects (`303`) to `returnUrl` with `emailConnection=connected`, `connectionId`, and `senderId` (or `emailConnectionError=<code>` on failure).

The automatically created `linked-mailbox` sender defaults to `nameSource: 'organization'` (without any `" via 876"` suffix) and `replyToSource: 'from'` (no `Reply-To` header so replies land directly in the mailbox). Stored secrets are never returned by API reads.
{% /step %}
{% step title="Test, tune limits, or disconnect" scope="server" expanded=false %}
- **Test:** Verifies the OAuth grant without sending email.
- **Update:** Adjusts `displayName`, `dailySendLimit`, or `isActive`.
- **Disconnect:** Revokes the provider grant where supported and soft-deletes the connection.
{% /step %}
{% /steps %}
{% /tab %}
{% tab label="Custom SMTP relay" %}
{% steps variant="numbered" %}
{% step title="Register the relay" scope="server" %}
Create an SMTP relay connection using port `465` (`tls`) or port `587` (`starttls`), a public hostname (private or local hosts are rejected with `communications/relay-host-not-allowed`), allowed `domains` and/or `addresses`, and a write-only password.
{% /step %}
{% step title="Test before enabling" scope="server" %}
A newly registered relay starts in `pending` status and cannot be activated until a connection test completes an SMTP handshake successfully.
{% /step %}
{% step title="Create a linked-mailbox sender" scope="server" %}
Create a `linked-mailbox` sender pointing `transportConnectionId` at the active relay using an email address permitted by the relay's allowed domains or addresses.
{% /step %}
{% /steps %}
{% /tab %}
{% /tabs %}

## What happens next

Connection reads expose live operational state: `status` (`pending`, `active`, `degraded`, `needs-reconnect`, `disabled`, `revoked`, `failed`), `accountEmail`, `scopes`, `dailyLimit`, `perMinuteLimit`, and `sentToday`.

Default per-mailbox rate limits are enforced per connection:
- **Gmail:** 20 messages/minute; 400/day for consumer accounts or 1,800/day for Google Workspace accounts.
- **Microsoft 365:** 30 messages/minute; 9,000/day.
- **Custom SMTP relay:** No built-in per-minute limit; enforces only an organization-configured `dailySendLimit`, if set.

## When something goes wrong

| Problem | Cause | Fix |
| --- | --- | --- |
| Send fails with `communications/connection-needs-reconnect` | Provider revoked the OAuth grant or the refresh token expired. | Reconnect the same mailbox using the existing `connectionId`. |
| Reconnect fails with `communications/mailbox-sender-mismatch` | A different Google or Microsoft account completed the OAuth prompt. | Sign in with the exact `accountEmail` tied to that connection. |
| Connection moves to `failed` on reconnect | Required send permission was withheld while reconnecting a `needs-reconnect` mailbox. | Repeat consent and grant the email send scope. |
| Send fails with `429 communications/connection-rate-limited` | Mailbox hit its per-minute or daily send limit. | Wait for the window to reset or raise `dailySendLimit` within provider limits. |
| Send fails with `communications/transport-not-supported` or `communications/transport-disabled` | Deployment transport flag is turned off (`transport-not-supported`), or the connection is inactive or not active/degraded (`transport-disabled`). | Verify deployment transport flags or re-enable and test the connection. |
| SMTP relay moves to `degraded` or warns `microsoft-basic-auth-retirement` | Authentication or TLS handshake errors, or a Microsoft basic-auth SMTP host was configured. | Fix credentials/TLS settings, or switch Microsoft 365 accounts to OAuth. |

{% under-the-hood title="Under the hood" targetEntity="service:apps/communications-api" %}
OAuth initiation, public callbacks (`/oauth/google/callback`, `/oauth/microsoft/callback`), SMTP relay validation, and per-mailbox rate limiting live in `apps/communications-api/src/modules/connections/` and are wrapped by `packages/communications/src/resources/connections.ts`. Credentials are sealed through WorkOS Vault in production or `SECURE_FIELD_KEY` in development.

{% source path="apps/communications-api/src/modules/connections/connections.oauth.ts" role="owner" /%}
{% source path="apps/communications-api/src/modules/connections/connections.relays.ts" role="owner" /%}
{% source path="apps/communications-api/src/modules/connections/connections.limits.ts" role="enforcer" /%}
{% source path="packages/communications/src/resources/connections.ts" role="caller" /%}
{% decision id="D19" plan="communications-documents" summary="Connected mailboxes and SMTP relays report accepted at most and check capability and org suppressions only" status="accepted" /%}
{% /under-the-hood %}
