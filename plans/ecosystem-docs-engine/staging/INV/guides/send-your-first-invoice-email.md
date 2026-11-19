---
title: Send your first invoice email
summary: Prepare, preview, test-send, and deliver your first customer invoice email in 876 Invoice through Billing and 876 Communications.
layer: guides
kind: quickstart
sources:
  - packages/invoice/src/session/resources/documents.ts
  - packages/invoice/src/session/resources/customers.ts
  - apps/invoice/src/app/(app)/_components/document-delivery/host-document-email-compose.tsx
  - apps/billing-api/src/modules/documents/document-email.service.ts
  - apps/billing-api/src/modules/document-deliveries/document-deliveries.routes.ts
replaces:
  - /root/projects/876/apps/docs/src/pages/guides/send-your-first-invoice-email.md
---

# Send your first invoice email

876 Communications is the only service that sends email. 876 Invoice sends requests to Billing, and Billing hands off delivery to Communications — you never configure email provider credentials inside Invoice.

## Before you begin

1. **Managed sender provisioning:** When your organization prepares or sends an email without selecting an explicit sender, Billing provisions the organization's free managed sender automatically (`{slug}@` on 876's platform domain, using the organization display name and organization reply address).
2. **Verified reply address:** Customers must have a valid reply destination. Communications uses your organization's verified support email first and falls back to the organization owner's verified email. If neither exists (`reply-to-required`), the Invoice email composer blocks sending and prompts inline for a reply email. Sending is also blocked if the resolved display name violates sender-name rules.
3. **Finalized invoice and recipient:** Confirm the invoice is finalized (open, sent, partially paid, overdue, or paid — draft, void, and uncollectible invoices cannot be emailed) and the customer has at least one email address.

## Steps

{% steps variant="numbered" %}
{% step title="Prepare the invoice email draft" scope="client" %}
Open the finalized invoice in 876 Invoice and select **Send email** (or call the Invoice session document email preparation method).

Preparing the email loads:
- The active default (or requested) email template.
- Active senders with their resolved From name, From address, Reply-To address, and any block reason.
- Default recipients (`to` pre-filled from the customer email, primary contact, and email-opted-in contacts, plus any default CC addresses).
- Available attachments and a read-only preflight status.

Preparation keeps the `{{documentUrl}}` placeholder unexpanded and neither creates a customer share link nor sends an email.
{% /step %}
{% step title="Customize the message and attachments" scope="client" %}
Edit the subject, body, sender, recipients, or attachments in the composer if needed. You can include up to 5 attachments totaling at most 10 MB (including any attached invoice PDF or statement). Edits apply only to this delivery and leave the saved template unchanged.
{% /step %}
{% step title="Preview or send a test email" scope="client" expanded=false %}
- **Preview:** Renders the composed HTML wrapped inside the organization's email branding with a placeholder `/example` link — creates no share link and sends nothing.
- **Test send:** Delivers exclusively to the signed-in member's account email, prefixes `[Test] ` to the subject, prepends a test banner, uses `/example` instead of creating a real share link, and leaves the invoice status unchanged.
{% /step %}
{% step title="Send the email with an idempotency key" scope="server" %}
Submit the email with a unique `Idempotency-Key` header (the session client generates a fresh UUID per send attempt). Billing generates the customer share link when `{{documentUrl}}` is present, renders any attached PDF or statement, creates the Communications delivery, records the delivery entry on the document timeline, and advances an open invoice to sent.

{% code language="ts" title="Prepare and send an invoice email via the session client" %}
```ts
const prepared = await invoice.documents.prepareEmail('invoice', invoiceId)
if (prepared.data) {
  const delivery = await invoice.documents.sendEmail('invoice', invoiceId, {
    senderId: prepared.data.sender.id,
    to: prepared.data.to,
    subject: prepared.data.subject,
    html: prepared.data.html,
    attachPdf: prepared.data.attachPdf,
  })
}
```
{% /code %}
{% /step %}
{% /steps %}

## Result

Communications returns an email delivery record starting at `queued`, moving through `submitting` to `sent` (managed or custom domain) or `accepted` (linked mailbox or SMTP relay), and updating to `delivered`, `bounced`, `complained`, or `failed` as provider webhooks arrive.

Billing's document timeline records the send event alongside customer activity. A **Viewed** status on an invoice comes from the customer opening the shared document link — not from an email tracking pixel.

## Next

- Use the same document email flow for quotes, sales receipts, credit notes, and payment receipts, and use customer statement email for statements.
- Configure a verified sending domain or linked mailbox in **Settings > Email** to send from your own address.
- Read the Communications delivery status and troubleshooting guides if an email is blocked or fails to deliver.

{% under-the-hood title="Under the hood" targetEntity="service:apps/billing-api" %}
Invoice browser calls route through `packages/invoice/src/session/resources/documents.ts` (`prepareEmail`, `previewEmail`, `sendEmail`, `sendTestEmail` targeting `/api/invoices/:id/email`, `/api/quotes/:id/email`, `/api/sales-receipts/:id/email`, `/api/credit-notes/:id/email`, and `/api/payments/:id/email`) and `customers.ts` (`statementEmail.{prepare,send,sendTest}` targeting `/api/customers/:id/statement/email`), which forward to `apps/billing-api/src/modules/documents/document-email.service.ts` and `apps/billing-api/src/modules/document-deliveries/`.

{% source path="packages/invoice/src/session/resources/documents.ts" role="owner" /%}
{% source path="packages/invoice/src/session/resources/customers.ts" role="owner" /%}
{% source path="apps/billing-api/src/modules/documents/document-email.service.ts" role="owner" /%}
{% source path="apps/billing-api/src/modules/document-deliveries/document-deliveries.routes.ts" role="owner" /%}
{% /under-the-hood %}
