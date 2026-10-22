# @876/documents

Domain-free document rendering for web and PDF.

The stylesheet is exported as a string so browser previews and headless HTML rendering use the same CSS without a Tailwind build at render time. Mount `TemplatedDocumentStyles` once beside a browser preview; `renderDocumentHtml` embeds it in the HTML head.

## Subpath exports

- `@876/documents/templated-document` — the single `TemplatedDocument` React renderer plus `TextLines` and `stripCurrencyPrefix` helpers.
- `@876/documents/types` — renderer input types (`TemplatedDocumentData`, lines, totals, addresses); amounts are display strings, never numbers.
- `@876/documents/styles` — self-contained `TEMPLATED_DOCUMENT_CSS` string and the `TemplatedDocumentStyles` mount component.
- `@876/documents/html` — `renderDocumentHtml` static HTML builder with escaped title/lang, embedded CSS, and `@page` size/margin rules.
- `@876/documents/render-payload` — Zod wire contract for the rendering service (`DocumentRenderPayload`, `DocumentRenderRequest`, `DocumentBatchRequest`).
- `@876/documents/client` — typed `createDocumentsClient` for `POST /v1/render` and `POST /v1/render/batch`.

## `renderDocumentHtml`

```ts
import { renderDocumentHtml } from '@876/documents/html';

const html = renderDocumentHtml({
  documentType: 'invoice',
  layout: 'standard',
  settings,
  branding,
  document,
  title: 'INV-1001',
});
```

## `createDocumentsClient`

```ts
import { createDocumentsClient } from '@876/documents/client';

const client = createDocumentsClient({
  baseUrl: 'http://localhost:4060',
  apiKey: process.env.DOCUMENTS_API_KEY ?? '',
});

const result = await client.render({ payload, filename: 'INV-1001.pdf' });
if (result.error) throw new Error(result.error.message);
const { bytes, pageCount, sha256 } = result.data;
```
