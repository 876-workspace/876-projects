---
title: Documents rendering pipeline and Billing snapshot architecture
summary: Stateless Chromium PDF rendering in the Documents service, shared document wire contracts, and immutable template versions, snapshots, and artifacts in Billing.
layer: internals
kind: architecture
sources:
  - apps/documents-api/src/application.ts
  - apps/documents-api/src/config/index.ts
  - apps/documents-api/src/modules/rendering/rendering.routes.ts
  - apps/documents-api/src/modules/rendering/rendering.service.ts
  - apps/documents-api/src/modules/rendering/annexure-images.ts
  - apps/documents-api/src/providers/chromium/index.ts
  - packages/documents/src/render-payload.ts
  - packages/documents/src/html.tsx
  - packages/documents/src/styles.tsx
  - packages/documents/src/background-patterns.ts
  - apps/billing-api/prisma/schema/document-template.prisma
  - apps/billing-api/prisma/schema/branding-preference.prisma
  - apps/billing-api/src/modules/document-rendering/document-archive.service.ts
replaces:
  - /root/projects/876/docs/architecture/027-document-templates-and-branding.md
---

# Documents rendering pipeline and Billing snapshot architecture

Document rendering is split between a domain-free rendering service (`apps/documents-api`), a shared rendering package (`@876/documents`), shared contracts in `@876/core`, and template/snapshot persistence owned by `apps/billing-api`.

## Why rendering runs in a dedicated stateless service

`apps/billing-api` runs Node with the `react-server` export condition (`tsx -C react-server`), under which `react-dom/server` throws on import. Isolating HTML-to-PDF rendering in `apps/documents-api` keeps Chromium, bundled fonts, and `react-dom/server` out of Billing while ensuring `apps/documents-api` holds no database connection and no financial domain logic.

## Service boundaries and wire contracts

| Component | Package / App | Responsibility |
| --- | --- | --- |
| Template & branding contracts | `@876/core/document-templates`, `@876/core/branding` (`packages/core/src/lib/`) | Zod settings schemas, built-in layout catalogs, section-level override resolver, `%token%` placeholder renderer, WCAG branding helpers, filename sanitization. |
| Domain-free renderer & wire schemas | `@876/documents` (`packages/documents`) | `TemplatedDocument` React component, self-contained `TEMPLATED_DOCUMENT_CSS`, `renderDocumentHtml()`, background pattern CSS, `DocumentRenderPayload` / `DocumentRenderRequest` / `DocumentBatchRequest` schemas, `createDocumentsClient()`. |
| Stateless PDF renderer | `apps/documents-api` | Express server mounting `GET /health`, `GET /ready`, `POST /v1/render`, and `POST /v1/render/batch` with a 15 MB JSON body cap and `documents.render.write` scoped service auth. |
| Persistence & orchestration | `apps/billing-api` (`document-templates`, `document-rendering`) | Template versions, assignments, branding preferences, immutable issued snapshots, PDF artifact metadata, Storage archiving (`document.archive`), and customer share links. |
| Editor & branding UI | `@876/invoice/react` (`packages/invoice/src/react/documents`), `@876/ui`, `@876/storage/organization-logo` | Template gallery, live editor, diffing, bulk PDF export dialog, branding settings form, and organization logo upload flow. |

## Render sequence and security posture

{% sequence title="Issued document PDF render and archive flow" actors=[{id:"host",label:"Invoice BFF"},{id:"billing",label:"Billing API"},{id:"docs",label:"Documents API"},{id:"storage",label:"Storage API"}] %}
{% sequence-step from="host" to="billing" label="Request PDF or send document" sync=true /%}
{% sequence-step from="billing" to="billing" label="Resolve template version, branding, snapshot, and base64 imageDataUrls" sync=true /%}
{% sequence-step from="billing" to="docs" label="POST /v1/render (scope: documents.render.write)" sync=true /%}
{% sequence-step from="docs" to="docs" label="Render HTML -> Chromium PDF (JS off, network blocked) -> pdf-lib headers/annexures" sync=true /%}
{% sequence-step from="docs" to="billing" label="PDF bytes + x-document-page-count, x-document-sha256, x-document-renderer" sync=true /%}
{% sequence-step from="billing" to="storage" label="Archive exact issued snapshot bytes via document.archive job" sync=false /%}
{% /sequence %}

### Chromium sandbox and post-processing

- **Concurrency and timeout:** `ChromiumProvider` serializes rendering to at most 2 concurrent Chromium contexts per process and aborts work after `DOCUMENTS_RENDER_TIMEOUT_MS` (default `20000` ms).
- **Zero network access:** Every browser context starts with `javaScriptEnabled: false` and a route interceptor that allows only `data:` and `about:blank` URLs. All logos, signatures, and background images arrive inline in `imageDataUrls` matching `^data:image/(png|jpeg|webp);base64,...$`.
- **Pagination and later-page headers:** Footers render in Chromium's margin box (`displayHeaderFooter: true`) with escaped HTML and baked-in background patterns. Because Chromium margin boxes cannot distinguish page 1 from later pages, `stampLaterPagesHeader` stamps `firstPageOnly` continuation lines onto pages 2..n via `pdf-lib` using Helvetica WinAnsi sanitization.
- **Annexures:** After Chromium generates the base PDF, `RenderingService` appends up to 3 base64 PDFs (`appendPdfs`) and then up to 3 base64 PNG/JPEG images (`appendImages` via `appendImageAnnexures`, each fitted and centered on its own portrait or landscape A4 page) before enforcing `DOCUMENTS_MAX_PAGES` (default `200`).
- **Batch output:** `POST /v1/render/batch` renders 1 to 25 items and returns either a merged PDF (`mode: "combined"`) or a deduplicated ZIP (`mode: "zip"` via `fflate`).
- **Response provenance headers:** Every render response sets `x-document-page-count`, `x-document-sha256`, and `x-document-renderer` (`documents-api/1`).

## Billing persistence models

{% entity name="DocumentTemplate" entityKey="data-model:apps/billing-api/DocumentTemplate" kind="data-model" owner="billing-api" %}
Stores an organization's template overrides per `documentType`, pointing at `currentVersionId` and soft-archiving via `deletedAt`.

{% source path="apps/billing-api/prisma/schema/document-template.prisma" symbol="DocumentTemplate" role="owner" /%}
{% /entity %}

{% entity name="DocumentSnapshot" entityKey="data-model:apps/billing-api/DocumentSnapshot" kind="data-model" owner="billing-api" %}
Append-only issued-document presentation snapshot locking `templateVersionId`, resolved `settings`, `branding`, formatted `presentation`, and `contentHash`. Database triggers reject updates; reissuing appends a higher `revision`.

{% source path="apps/billing-api/prisma/schema/document-template.prisma" symbol="DocumentSnapshot" role="owner" /%}
{% /entity %}

| Table | Purpose | Mutability rule |
| --- | --- | --- |
| `billing_document_templates` | Organization template catalog (`layout`, `isDefault`, `status`, override `settings`, `currentVersionId`). | Soft-deleted via `deletedAt` to preserve historical references. |
| `billing_document_template_versions` | Published immutable template presentations keyed by `(templateId, versionNumber)`. | Append-only; database trigger rejects `UPDATE`. Restoring an old version publishes a new version row. |
| `billing_customer_document_templates` | Per-customer default template per `documentType`. | Upsert/delete by `(tenantId, customerId, documentType)`. |
| `billing_document_template_selections` | Per-document template override keyed by opaque `(tenantId, documentType, resourceId)`. | Upsert/delete while document is editable. |
| `billing_document_snapshots` | Immutable renderer-ready payload + resolved settings/branding for issued documents. | Append-only; database trigger rejects `UPDATE`. Content-hash idempotent. |
| `billing_document_artifacts` | Audit log of every produced PDF (`pageCount`, `byteSize`, `sha256`, `renderer`, optional `fileId` + `archivedAt`). | Append-only except one-time `(fileId, archivedAt)` backfill by `document.archive` (trigger-enforced). |
| `billing_document_archive_cache` | Short-lived binary cache of first-rendered issued snapshot bytes (up to 20 MB) until `document.archive` uploads to Storage. | First write wins; deleted once archived. |
| `billing_document_share_links` | Customer share bearer tokens stored only as `tokenHash` (SHA-256) with `expiresAt` and `revokedAt`. | Append-only except setting `revokedAt`. |
| `billing_document_deliveries` | Append-only customer document delivery facts (`email`, `marked-sent`, `scheduled-email`, `reminder`, `test`) with provider status relay fields. | Append-only except provider status updates from Communications. |
| `billing_document_views` | Customer views of shared document pages storing salted SHA-256 `ipHash` (never raw IP) and `userAgentFamily`. | Append-only. |
| `billing_branding_preferences` | Per-tenant `accentColor`, `appearance`, `sidebarTone`, and `showPoweredBy`. | Resolved defensively via `resolveBranding` so older snapshots keep valid defaults. |

## Environment configuration

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `API_URL` | Yes | — | Core API base URL used to verify scoped `documents.render.write` credentials. |
| `PORT` | No | `4060` | HTTP listen port. |
| `DOCUMENTS_CHROMIUM_PATH` | No | `@sparticuz/chromium` | Optional local Chromium executable path override. |
| `DOCUMENTS_RENDER_TIMEOUT_MS` | No | `20000` | Per-render timeout in milliseconds. |
| `DOCUMENTS_MAX_PAGES` | No | `200` | Maximum allowed page count per single or batch render. |
| `ENVIRONMENT` | No | `development` | Runtime environment label. |
| `LOG_LEVEL` | No | `info` | Structured logger verbosity. |

## Used by

{% used-by targets=["feature:DOC/document-templates-and-branding"] %}
- 876 Invoice template gallery, editor, preview, download, bulk export, and branding settings (`packages/invoice/src/react/documents/`).
- Billing document PDF generation, share links, and email PDF attachments (`apps/billing-api/src/modules/document-rendering/` and `document-deliveries/`).
{% /used-by %}

## Implementation and decisions

{% source path="apps/documents-api/src/application.ts" symbol="createApp" role="owner" /%}
{% source path="apps/documents-api/src/modules/rendering/rendering.routes.ts" symbol="renderingRoutes" role="owner" /%}
{% source path="apps/documents-api/src/modules/rendering/rendering.service.ts" symbol="RenderingService" role="owner" /%}
{% source path="apps/documents-api/src/modules/rendering/annexure-images.ts" symbol="appendImageAnnexures" role="owner" /%}
{% source path="apps/documents-api/src/providers/chromium/index.ts" symbol="ChromiumProvider" role="owner" /%}
{% source path="packages/documents/src/render-payload.ts" symbol="documentRenderRequestSchema" role="owner" /%}
{% source path="apps/billing-api/prisma/schema/document-template.prisma" role="owner" /%}
{% source path="apps/billing-api/prisma/schema/branding-preference.prisma" role="owner" /%}
{% decision id="ADR-027" summary="One template/branding contract, Billing snapshot storage, and stateless Chromium PDF rendering" status="accepted" /%}
