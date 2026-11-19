---
title: Email templates and placeholders
summary: Category-scoped email templates, HTML sanitization allow-lists, system template cloning and reset, test sends, and the complete placeholder catalog.
layer: guides
kind: feature
sources:
  - packages/communications/src/placeholders.ts
  - packages/communications/src/email-body-html.ts
  - apps/communications-api/src/modules/templates/templates.renderer.ts
  - apps/communications-api/src/modules/templates/templates.sanitize.ts
  - apps/communications-api/src/modules/templates/templates.preview.ts
  - apps/communications-api/src/modules/templates/templates.service.ts
replaces:
  - /root/projects/876/apps/docs/src/pages/guides/email-templates-and-placeholders.md
---

# Email templates and placeholders

Email templates define reusable subject lines and rich-text bodies scoped to a single email category (such as `invoice`, `payment-reminder`, or `subscription.renewal-upcoming`), with strict placeholder validation and HTML sanitization on both save and render.

## In plain words

Every email category comes with a read-only system template and a fixed list of allowed `{{placeholder}}` keys. Organizations can clone, customize, preview, test-send, and set default templates in **Settings > Email > Templates**, or reset any category back to the 876 system default without losing formatting safety.

## How to use it

1. Open **Settings > Email > Templates** (requires `settings.edit` permission).
2. Select a category and **Clone** a system template (cloned templates start with no bound sender and `isDefault: false`) or create a custom template.
3. Edit the subject and body using the rich-text toolbar (**Paragraph**, **Heading 2**, **Heading 3**, bold, italic, underline, lists, alignment, links, divider, button blocks, and **Insert placeholder**).
4. Click **Preview** to render the template with sample values inside your organization's branded email shell, or click **Send test to me** to deliver a `[Test] ` email solely to your signed-in account email.
5. Set the template as the organization default for its category, or click **Reset to 876 default** to replace the organization's default template with a fresh copy of the system template.

## How it works

### Strict HTML sanitization and button blocks

Template bodies are restricted to a shared HTML allow-list enforced on save, again after variable interpolation, and again by Billing at send time:

- **Allowed tags:** `p`, `br`, `strong`, `b`, `em`, `i`, `u`, `s`, `ul`, `ol`, `li`, `a`, `blockquote`, `h1`, `h2`, `h3`, `hr`, `code`, `pre`. Scripts, `<style>`, `<img>`, `<table>`, `<svg>`, forms, and inline event handlers are stripped.
- **Allowed attributes:** `href`, `rel`, and `target` on links; `data-button="true"` on paragraphs for call-to-action button blocks; `style` restricted strictly to `text-align` (`left`, `right`, `center`, or `justify`).
- **Safe URLs:** Only `https`, `http`, `mailto`, and `tel` schemes are allowed (protocol-relative links are rejected). At render time, unsafe rendered `href` or `src` attributes are rewritten to `#`, links receive `rel="noopener noreferrer"` and `target="_blank"`, and valid `http(s)` button blocks are styled with the organization's accent color (non-`http(s)` buttons degrade to plain paragraphs).
- **Single-line subjects:** Subjects are limited to 998 characters and reject `\r` and `\n` both on save and after placeholder interpolation.

### Placeholder validation and escaping

- Communications validates every `{{key}}` against the template category's catalog (`422 communications/template-placeholder-unknown`).
- Rendering refuses missing variables (`422 communications/template-render-failed`) and rejects prototype property names (`toString`, `constructor`, `__proto__`).
- Interpolated values are HTML-escaped (`&`, `<`, `>`, `"`, `'`) before insertion.
- System templates are read-only (`communications/template-read-only`).
- Test sends always target the signed-in member's account email (failing with `billing/email-test-recipient-required` if unset), require an `Idempotency-Key`, prepend *"This is a test. It was sent only to you."*, include the managed footer when the active sender is `managed`, record `resourceType: "email_template_test"`, and do not alter any financial document status.

## Options

### Shared optional organization contact placeholders

Every category below accepts four optional organization contact keys (`required: no`), passed as empty strings when unset (Billing populates support email and phone from the organization's support contact first, falling back to primary email/phone):

| Key | Label | Sample |
| --- | --- | --- |
| `organizationSupportEmail` | Support email | `help@acme.example` |
| `organizationSupportPhone` | Support phone | `+1 876 555 0100` |
| `organizationSupportUrl` | Support link | `https://acme.example/support` |
| `organizationWebsite` | Website | `https://acme.example` |

### Category placeholder catalog

All keys listed per category below are required (`required: yes`) in addition to the four optional organization contact keys above.

#### Document and reminder categories

| Category | Required placeholders |
| --- | --- |
| `invoice` | `organizationName`, `customerName`, `contactFirstName`, `documentNumber`, `documentType`, `documentDate`, `documentTotal`, `currency`, `documentUrl`, `balanceDue`, `amountPaid`, `dueDate` |
| `quote` | `organizationName`, `customerName`, `contactFirstName`, `documentNumber`, `documentType`, `documentDate`, `documentTotal`, `currency`, `documentUrl`, `expiryDate` |
| `sales-receipt` | `organizationName`, `customerName`, `contactFirstName`, `documentNumber`, `documentType`, `documentDate`, `documentTotal`, `currency`, `documentUrl` |
| `credit-note` | `organizationName`, `customerName`, `contactFirstName`, `documentNumber`, `documentType`, `documentDate`, `documentTotal`, `currency`, `documentUrl`, `creditAmount`, `creditBalance` |
| `payment-receipt` | `organizationName`, `customerName`, `contactFirstName`, `documentNumber`, `documentType`, `documentDate`, `documentTotal`, `currency`, `documentUrl`, `amountPaid`, `paymentAmount`, `paymentDate`, `paymentMethod` |
| `customer-statement` | `organizationName`, `customerName`, `contactFirstName`, `balanceDue`, `statementStartDate`, `statementEndDate`, `statementBalance` |
| `payment-reminder` | `organizationName`, `customerName`, `contactFirstName`, `documentNumber`, `balanceDue`, `dueDate`, `daysOverdue`, `documentUrl` |

#### Subscription lifecycle and account categories

All `subscription.*` categories share `organizationName`, `customerName`, and `planName`. Except for `subscription.draft-invoice-ready` and `subscription.advance-billing-failed`, they also share `contactFirstName`, `subscriptionAmount`, `billingInterval`, and `manageSubscriptionUrl`:

| Category | Additional required placeholders |
| --- | --- |
| `subscription.subscription-started` | `nextBillingDate` |
| `subscription.trial-started` | `trialEndDate` |
| `subscription.trial-ending` | `trialEndDate` |
| `subscription.renewal-upcoming` | `nextBillingDate` |
| `subscription.payment-succeeded` | `paymentAmount`, `paymentDate`, `paymentMethod` |
| `subscription.invoice-issued` | `documentNumber`, `documentTotal`, `dueDate`, `documentUrl` |
| `subscription.payment-failed` | `retryNotice` |
| `subscription.plan-changed` | `nextBillingDate` |
| `subscription.cancellation-scheduled` | `cancellationDate` |
| `subscription.subscription-canceled` | `cancellationDate` |
| `subscription.subscription-reactivated` | `nextBillingDate` |
| `subscription.subscription-paused` | _(shared subscription keys only)_ |
| `subscription.subscription-resumed` | `nextBillingDate` |
| `subscription.refund-issued` | `refundAmount` |
| `subscription.draft-invoice-ready` | `organizationName`, `customerName`, `planName`, `documentUrl` |
| `subscription.advance-billing-failed` | `organizationName`, `customerName`, `planName`, `manageSubscriptionUrl` |
| `account.organization-ready` | `organizationName`, `contactFirstName`, `organizationReadyUrl` |

### Key labels and sample values

| Key | Label | Group | Sample |
| --- | --- | --- | --- |
| `organizationName` | Organization name | `organization` | `Acme Studio` |
| `customerName` | Customer name | `customer` | `Blue Mountain Coffee Ltd` |
| `contactFirstName` | Contact first name | `customer` | `Jordan` |
| `documentNumber` | Document number | `document` | `INV-000123` |
| `documentType` | Document type | `document` | `invoice` |
| `documentDate` | Document date | `document` | `2026-11-16` |
| `documentTotal` | Document total | `document` | `JMD 125,000.00` |
| `currency` | Currency | `document` | `JMD` |
| `balanceDue` / `statementBalance` | Balance due / Statement balance | `document` | `JMD 75,000.00` |
| `amountPaid` / `paymentAmount` | Amount paid / Payment amount | `document` / `payment` | `JMD 50,000.00` |
| `dueDate` / `expiryDate` / `nextBillingDate` / `cancellationDate` | Dates | `document` / `subscription` | `2026-12-16` |
| `trialEndDate` | Trial end date | `subscription` | `2026-11-30` |
| `creditAmount` / `creditBalance` | Credit amount / Remaining credit | `document` | `JMD 10,000.00` |
| `paymentDate` / `paymentMethod` | Payment date / method | `payment` | `2026-11-16` / `Bank transfer` |
| `statementStartDate` / `statementEndDate` | Statement range | `document` | `2026-10-01` / `2026-10-31` |
| `daysOverdue` | Days overdue | `document` | `14` |
| `planName` / `subscriptionAmount` / `billingInterval` | Plan summary | `subscription` | `Pro` / `JMD 5,000.00` / `month` |
| `refundAmount` | Refund amount | `payment` | `JMD 5,000.00` |
| `retryNotice` | Payment retry notice | `subscription` | `We will try again on 2026-11-19.` |
| `documentUrl` | Document link | `links` | `https://invoice.876.dev/share/example` |
| `manageSubscriptionUrl` | Manage subscription link | `links` | `https://876.dev/app/wallet-subscriptions` |
| `organizationReadyUrl` | Organization link | `links` | `https://876.dev/acme-studio` |

{% under-the-hood title="Under the hood" targetEntity="service:apps/communications-api" %}
The placeholder catalog is owned by `packages/communications/src/placeholders.ts` and HTML allow-list rules live in `packages/communications/src/email-body-html.ts`. Template sanitization, escaping, URL neutralization, and button rendering live in `apps/communications-api/src/modules/templates/`.

{% source path="packages/communications/src/placeholders.ts" role="owner" /%}
{% source path="packages/communications/src/email-body-html.ts" symbol="EMAIL_BODY_HTML_ALLOW_LIST" role="owner" /%}
{% source path="apps/communications-api/src/modules/templates/templates.renderer.ts" role="owner" /%}
{% source path="apps/communications-api/src/modules/templates/templates.sanitize.ts" role="enforcer" /%}
{% decision id="D12" plan="communications-documents" summary="Category-scoped templates, strict HTML allow-list, placeholder validation, and read-only system templates" status="accepted" /%}
{% /under-the-hood %}
