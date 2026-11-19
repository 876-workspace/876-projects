---
title: Document templates and branding
summary: Customize customer-facing PDF templates, layout overrides, branding colors, annexures, and immutable document snapshots across finance apps.
layer: guides
kind: feature
sources:
  - packages/core/src/lib/document-templates/schema.ts
  - packages/core/src/lib/document-templates/layouts.ts
  - packages/core/src/lib/document-templates/resolve.ts
  - packages/core/src/lib/branding/index.ts
  - packages/documents/src/templated-document.tsx
  - packages/invoice/src/react/documents/document-template-editor.tsx
  - apps/billing-api/src/modules/document-templates/document-templates.service.ts
  - apps/documents-api/src/modules/rendering/rendering.service.ts
replaces:
  - /root/projects/876/docs/architecture/027-document-templates-and-branding.md
---

# Document templates and branding

Document templates and branding control how customer-facing financial documents, emails, shared links, and finance workspaces look for an organization.

## In plain words

Organizations can pick a built-in layout for each document type, adjust typography, margins, labels, columns, totals, headers, footers, and annexures, and set a shared brand accent and logo. Every screen preview, print view, PDF download, email attachment, bulk export, and customer share link renders through one unified template engine.

## How to use it

1. Open **Settings > Branding** in 876 Invoice to upload the organization logo, choose an accent color, pick the default appearance (system, light, or dark), set the sidebar tone, and toggle the optional "Powered by 876" mark.
2. Open **Settings > Templates** to browse layouts for invoices, quotes, sales receipts, credit notes, payment receipts, and customer statements.
3. Duplicate or customize a layout to adjust general styling, header and footer text, transaction labels, line-item columns, totals, notes, payment options, bank details, or annexure pages.
4. Set an organization default per document type, assign a customer-specific template override, or switch the template on an individual draft document.

## How it works

### Override-only resolution

Templates store a layout key, default flag, and only the fields that differ from the layout's built-in defaults. Resolution walks section by section from layout defaults through stored overrides. If a stored section fails validation after a schema update, that section falls back to its built-in default so a document never fails to render.

An organization with no saved template rows renders with the Standard layout and default platform branding, requiring no backfill.

### Template assignment priority

When Billing prepares a document for rendering, it selects the template in strict precedence order:

1. An explicit template ID passed on the render request.
2. A per-document template selection attached to that specific record.
3. A customer preference configured for that document type.
4. The organization's active default template for that document type.
5. The built-in Standard layout.

If a selected or customer-assigned template has been archived, resolution skips it and continues down the priority list. Inactive templates are also skipped for customer preferences, while an explicit request or existing per-document pin still renders so issued documents never break.

### Live drafts and immutable issued snapshots

Draft documents render live against the current template, branding, and customer fields. Once a document is issued, Billing locks an immutable snapshot containing the resolved layout, template version, settings, branding, and formatted financial presentation. Later edits to templates, branding, or customer records never alter already-issued documents.

Live payment-state overlays update only the display strings for paid amount, credited amount, and balance due when re-displaying a snapshot.

## Options

### Supported document types

Templates apply independently across six financial document types:

| Document type | Thermal receipt paper sizes allowed | Notes |
| --- | --- | --- |
| `invoice` | No | Standard page sizes only. |
| `quote` | No | Standard page sizes only. |
| `sales-receipt` | Yes | Supports standard page and thermal receipt widths. |
| `credit-note` | No | Standard page sizes only. |
| `payment-receipt` | Yes | Supports standard page and thermal receipt widths. |
| `customer-statement` | No | Supports ledger and unpaid statement layouts. |

### Branding reach

Organization branding applies consistently across four surfaces:

- **PDF and print documents:** Applies logo, accent color, typography, and optional "Powered by 876" mark.
- **Document emails:** Wraps outbound email bodies with the organization logo, accent rule, and optional footer mark, with all interpolated text escaped.
- **Shared document links:** Opens customer share pages in the organization's brand theme rather than a bare file download.
- **Finance app chrome:** Applies the organization accent to primary controls, focus rings, and active navigation, along with sidebar tone and default color mode for members who have not set a personal preference.

## Rules

- **No organization HTML or CSS:** Custom markup is never accepted. Template text uses plain text with `%token%` placeholders rendered safely as escaped text nodes.
- **Keyed list stability:** Stored overrides can restyle built-in table columns and transaction detail fields, while default membership and ordering stay governed by the layout contract.
- **Safe annexures and images:** Background images, signatures, logos, and annexures (up to 3 appended PDFs and up to 3 appended PNG or JPEG images per document) are verified before rendering and passed inline as encoded payloads so the PDF renderer performs zero outbound network requests.
- **Soft-archived templates:** Deleting a template archives it so historical template versions referenced by issued snapshots remain intact.

## Limits

- **Templates per document type:** Up to 25 non-archived templates per document type in an organization.
- **Maximum pages per render or batch:** 200 pages by default.
- **Batch export size:** 1 to 25 documents per request, returned either as a single combined PDF or a ZIP archive.
- **Appended annexures:** Up to 3 PDF annexures and up to 3 image annexures per document render.
- **Issued PDF archive ceiling:** Single-document PDFs up to 20 MB are cached and archived in Storage.

{% callout type="note" title="Authorization" %}
Tenant users manage templates and branding with sales read and write permissions. Service integrations use Billing invoice read and write scopes.
{% /callout %}

{% under-the-hood title="Under the hood" targetEntity="service:apps/documents-api" %}
Billing resolves template versions, snapshots, branding, and image assets in PostgreSQL, then calls the stateless Documents rendering service (`apps/documents-api`) over HTTP with the `documents.render.write` service scope. Chromium renders with JavaScript disabled and all external network requests aborted.

{% source path="packages/core/src/lib/document-templates/resolve.ts" role="owner" /%}
{% source path="packages/core/src/lib/branding/index.ts" role="owner" /%}
{% source path="packages/documents/src/templated-document.tsx" symbol="TemplatedDocument" role="owner" /%}
{% source path="apps/documents-api/src/modules/rendering/rendering.service.ts" symbol="RenderingService" role="owner" /%}
{% decision id="ADR-027" summary="Unified domain-free document templates, branding, immutable versions, and stateless PDF rendering" status="accepted" /%}
{% /under-the-hood %}
