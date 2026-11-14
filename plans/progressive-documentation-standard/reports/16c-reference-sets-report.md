# Phase 16c: Reference Sets — Implementation Report

## Pre-Implementation Inspection

### Existing Renderers (3-line summaries)

- **`src/features/docs/components/docs-reference.tsx`**
  1. Rendered generated reference snapshots (`openapi`, `mcp-tool-registry`, `error-catalog`, `config`, `schema`, `typedoc`, `cli`, `job-registry`, `storybook`) inside a single-column wrapper.
  2. In `openapi`, mounted `<DocsApiExplorer>` at the top followed by single-column `<details>` blocks per operation (without `id={operation.operationId}`, `id="introduction"`, or `id="authentication"`), and used `<pre>{JSON.stringify(...)}</pre>` for parameter and response schemas.
  3. In `error-catalog`, prefixed each entry's anchor `id` with `error-${encodeURIComponent(entry.code)}` instead of the plain error code; in `mcp-tool-registry`, rendered single-column tool sections without `id={tool.name}` or a right-column input example.

- **`src/features/docs/components/docs-code-panel.tsx`**
  1. Rendered a single `<section aria-label="Code examples">` card with an optional `[role="tablist"]` language switcher (shown only when `examples.length > 1`), a header row with the example title and Copy button, and one `<pre><code>` block.
  2. Held the active tab index in component-local `useState(0)` without reading or persisting the chosen language in `window.localStorage` (`docs.codeLanguage`).
  3. Had no top call bar for an HTTP method badge + path or callable signature/usage line, and no second `Response` block below the request/call code.

- **`src/features/docs/components/docs-api-explorer.tsx`**
  1. Rendered a client-side "Try the API" `<section>` for an OpenAPI document with an operation `<select>`, server URL selector, path/query parameter inputs, an optional JSON body `<textarea>`, and a "Send request" button.
  2. Dispatched requests through the same-origin `/api/docs-try-it` proxy and displayed the returned HTTP status, content type, and response body preview.
  3. Was mounted at the top of the `openapi` case in `DocsReference` ahead of the operation reference sections instead of below the per-operation two-column reference blocks.

- **`src/features/docs/components/docs-shell.tsx`**
  1. Rendered the Docs layout grid with left navigation (`240px` on `md+`), a `<main id="docs-main-content">` centre column (`max-w-[72ch]`), and an optional `<aside>` right column (`xl:block`) choosing `aside ?? toc`.
  2. Applied `xl:grid-cols-[240px_minmax(0,1fr)_360px]` whenever `aside` was truthy, or `xl:grid-cols-[240px_minmax(0,1fr)_200px]` when `toc` was truthy.
  3. Constrained `<main>` to `max-w-[72ch]` even when neither `aside` nor `toc` was present (such as full-width two-column generated reference pages or single-column object pages without an example).

- **`codeExamplesFromFields` in `src/features/docs/docs-units.ts`**
  1. Extracted `DocsCodeExample[]` (`{ language, title, code }`) from `fields.examples` (matching `{ language, code }` items or string arrays) and `fields.example` (string).
  2. Synthesized a fallback `curl` example for `endpoint` units when `method` and `path` were present, and a fallback TypeScript signature example for `sdk-method` units when `signature` was present.
  3. Did not attach `method`, `path`, `call`, or `response` metadata to `DocsCodeExample`, and did not extract right-column examples for `symbol`, `cli-command`, `sdk-resource`, or `data-model` units.

### Template Field Names (`sdk/src/docs-templates.ts`)

- **`endpoint`**: `method`, `path`, `auth`, `permissions`, `dataScope`, `params`, `requestBody`, `responses`, `errors`, `sideEffects`, `example`
- **`sdk-method`**: `resource`, `signature`, `parameters`, `returns`, `errors`, `examples`, `since`
- **`sdk-resource`**: `name`, `package`, `description`, `object`, `methods`, `events`, `example`
- **`symbol`**: `signature`, `parameters`, `returns`, `throws`, `example`
- **`cli-command`**: `usage`, `args`, `flags`, `exitCodes`, `env`
- **`data-model`**: `name`, `fields`, `relations`, `indexes`, `constraints`

---

## Changes Made

1. **Callable & Object Reference Units (`src/features/docs/docs-units.ts`, `src/features/docs/docs-page-view.ts`)**
   - Extended `DocsCodeExample` with optional `method`, `path`, `call`, and `response` fields.
   - Exported `CALLABLE_UNIT_KINDS` (`endpoint`, `sdk-method`, `symbol`, `cli-command`), `OBJECT_UNIT_KINDS` (`sdk-resource`, `data-model`), and helpers `isCallableUnitKind`, `isObjectUnitKind`, and `isReferenceUnitKind`.
   - Updated `codeExamplesFromFields` so callable units attach `method` + `path` (for `endpoint`) or `call` (`signature` for `sdk-method`/`symbol`, `usage` for `cli-command`) and `response` (from per-example `response`/`output`/`result`, top-level `responseExample`/`response`, or first `responses` entry), and object units (`sdk-resource`, `data-model`) extract right-column JSON/code examples when present and return `[]` when absent.
   - Updated `buildDocsPageView` so right-column fields (`method`, `path`, `signature`, `usage`, `example`, `examples`, `response`, `responseExample`, `objectExample`) are not duplicated in the centre column when the right column renders them, and object pages support `Relations` and `Methods` sections cleanly.

2. **Parameter Tables, Return Values, and Object Method Links (`src/features/docs/components/docs-fields.tsx`, `src/features/docs/components/docs-data.tsx`, `src/features/docs/components/docs-shell.tsx`)**
   - Added `ParameterTable` in `DocsFields` for `parameters`, `params`, `object`, `fields`, `args`, and `flags`:
     - Displays parameter `name` in `<code>`, `type` in `<code>`, `required` or `optional` (plus `nullable` and `in <location>` when present), `Default: <code>...</code>` when a default is present, and `description`.
     - Computes nesting depth from `.` segments in `row.name` (`address.city` -> `data-depth="1"`) and indents nested rows via `paddingLeft`.
   - Formatted `returns` records (`{ type, description }`) with the return type in `<code>` and its description.
   - Rendered `sdk-resource` `methods` items (`{ name, unitKey, signature, summary }`) as links to their `sdk-method` pages when `unitKey` or `pageKey` is present.
   - Omitted empty fields and avoided duplicate `<h3>` headings inside `DocsFields` when the surrounding `DocsDetail` block `<h2>` already has the same title.
   - Updated `DocsDetail` and `DocsShell` with `data-columns="2"` / `data-columns="1"`, `data-column="centre"`, sticky desktop `data-column="right"` (`hidden xl:block`), and narrow-screen (`xl:hidden`) `data-column="right"` directly after the primary centre block.

3. **Persistent Language Switcher & Call/Response Header (`src/features/docs/components/docs-code-panel.tsx`)**
   - Exported `DOCS_CODE_LANGUAGE_STORAGE_KEY = 'docs.codeLanguage'`.
   - On mount and when switching tabs, reads and writes `window.localStorage.getItem('docs.codeLanguage')` / `setItem('docs.codeLanguage', ...)` inside `try/catch` blocks so unavailable storage never throws.
   - Added the top call bar showing the uppercase HTTP method badge + path (when `method` and `path` are set) or the signature/usage line (when `call` is set), and an optional `Response` block below the request/call code.

4. **Generated Reference Snapshots (`src/features/docs/components/docs-reference.tsx`)**
   - **`openapi`**:
     - Added Basics blocks `<section id="introduction">` (info title, description, server URLs) and `<section id="authentication">` (security schemes and scopes) when present in the spec.
     - Replaced `<details>` operation rows with two-column `<section id={operation.operationId} data-columns="2">` blocks:
       - Centre column (`data-column="centre"`): summary heading, method badge + `<code className="font-mono">{operation.path}</code>`, description (or `Not documented yet`), parameters table, `PropertyTable` for request body schema, and `2xx` returns / `4xx`/`5xx` errors with `PropertyTable` instead of `<pre>{JSON.stringify(...)}</pre>`.
       - Right column (`data-column="right"`): `DocsCodePanel` with a generated `curl` request, any matching SDK method examples, and the first response example JSON.
     - Moved `<DocsApiExplorer>` below the operation blocks.
   - **`error-catalog`**: Changed each error section's `id` to the plain `entry.code` (and updated `renamedTo` anchor links to `#${entry.renamedTo}`).
   - **`mcp-tool-registry`**: Rendered each tool as `<section id={tool.name} data-columns="2">` with description (`Not documented yet` when missing), `Input` and `Output` `PropertyTable`s in the centre column, and `ReferenceExamples` for `tool.inputSchema` in the right column.
   - **`typedoc`, `cli`, `job-registry`**: Show `Not documented yet` when a symbol, command, or job has no description.

---

## Verification

- `pnpm exec vitest run src/features/docs` — **17 passed (17 test files), 106 passed (106 tests)**
- `pnpm exec eslint src/features/docs` — **0 errors, 0 warnings**

## Orchestrator review (attempt 1)

Built by agy on Gemini 4 Argon high after a first agy3 run stalled with no edits and was stopped. Re-run by the orchestrator (observed): web docs, project docs, hub, page and docs API route tests 29 files / 155 passed; eslint on `src/features/docs` clean; `git diff --check` clean. Spot-checked in code: Introduction and Authentication blocks, `docs.codeLanguage` storage key, `curl -X`, nested parameters with Required/Optional, `xl` right column and sticky code panel, plain-code ids in the error catalog. Not run: type-checks (host OOM).
