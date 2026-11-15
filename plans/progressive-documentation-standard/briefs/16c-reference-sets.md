---
size: medium
parent: 16-catalog
dependsOn:
  - 16b-docs-hub-and-product-pages
scopePaths:
  - src/features/docs
forbiddenPaths:
  - apps/api
  - sdk
  - mcp
---

# Phase 16c: Reference sets

Size: M. Worker: Gemini Flash High. Parent: `16-catalog.md`. Depends on: 16b accepted. Replaces the former Phase 8d.

## Goal

Inside a reference doc set (API reference, SDK reference, CLI reference, MCP tools) every operation reads like Stripe's API reference: description, parameters with types, return value and errors in the centre; the call, an example and its result on the right. Object pages show attributes in the centre and one example on the right. Generated reference pages show each operation as its own two-column block with an anchor the set menu links to. Proven by the web tests below.

## Confirm first (orchestrator, before launch)

- What `src/features/docs/components/docs-reference.tsx` (`DocsReference`, `PropertyTable`, `SchemaContent`, `ReferenceExamples`, `SampleBlock`), `docs-code-panel.tsx` (`DocsCodePanel`) and `docs-api-explorer.tsx` render today, for which renderer keys and page kinds, and from which fields. Describe each in three lines here. This brief reuses them and changes only what differs from the layout below.
- The field names of `endpoint`, `sdk-method`, `sdk-resource`, `symbol`, `cli-command` and `data-model` at launch (Phase 2 may have changed them). List them here.
- That `DocsShell` (`docs-shell.tsx`) still has `aside` for the right column, and that `codeExamplesFromFields` (`docs-units.ts`) builds the right column's examples today.
- Whether the generated `openapi` renderer already emits an element `id` per operation. If not, step 3 adds it.

## Context

- `plans/progressive-documentation-standard/decisions/D25-reference-reads-like-stripe.md` (the layout table) and `D28-reference-sets-read-like-stripes-api-reference.md`. Read both in full.
- Known fields today: `endpoint`: `method`, `path`, `auth`, `permissions`, `dataScope`, `params`, `requestBody`, `responses`, `errors`, `sideEffects`, `example`. `sdk-method`: `resource`, `signature`, `parameters`, `returns`, `errors`, `examples`, `since`. `sdk-resource`: `name`, `package`, `description`, `object`, `methods`, `events`. `symbol`: `signature`, `parameters`, `returns`, `throws`, `example`. `cli-command`: `usage`, `args`, `flags`, `exitCodes`, `env`. `data-model`: `name`, `fields`, `relations`, `indexes`, `constraints`.
- Labels: `guidance/agent-text.md` §6.1 (`Request`, `Response`, `On this page`).
- The set menu (16b, `docs-set-menu.tsx`) already links generated operations to `pageKey#anchor`.

## Decisions that apply

- **D25**: "Every reference page for something callable (`endpoint`, `sdk-method`, `symbol`, `cli-command`) has the same two-column layout on wide screens… An object page (`sdk-resource`, `data-model`) has the description and every attribute with its type in the centre, and one example of the object on the right. On a narrow screen the right column follows each block it belongs to… The layout is built from template fields… No new field is needed."
- **D28**: "For a generated OpenAPI operation the right column shows the method and path, a `curl` request built from the operation's parameters and example values, and the first documented response example."
- **D32**: empty fields and placeholder prose are not shown; this layout applies the same rules.

## Steps

1. **Callable pages** (`endpoint`, `sdk-method`, `symbol`, `cli-command`). Centre, in order: the page title; the description (the page summary, then the `Usage` or `Request` block's prose); a parameters list where each parameter shows its name, type, `required` or `optional`, its default when it has one, and its meaning, with nested names (containing a dot) indented under their parent; the return value or responses with type and meaning; the errors with code and when each occurs; side effects for endpoints. Right, sticky while the page is in view: the call (for `endpoint` the method badge and path; otherwise the signature or usage line) and the first example, then the response or return value of that example, all in `DocsCodePanel`.
2. **Object pages** (`sdk-resource`, `data-model`). Centre: the description and every attribute with its type and meaning (`object` for `sdk-resource`, `fields` for `data-model`), then relations and the list of methods linked to their pages. Right: one example of the object when a field holds one; otherwise no right column.
3. **Generated OpenAPI pages.** Render each snapshot operation as a block with `id={operationId}`: centre has the summary as heading, the description, parameters (`PropertyTable`), request body and responses; right has the method badge and path, a `curl` example built from the method, the server URL in the document when present (else `https://api.example.com`), the path with each path parameter written as `{name}`, required query parameters with their example or `<name>`, and a JSON body from the request body's example when present; then the first response that has an example. Keep `DocsApiExplorer` where it is used today, below the blocks.
3a. **Basics.** At the top of a generated OpenAPI page render `id="introduction"` (the document's `info.title`, `info.description` as Markdown, and its server URLs) and `id="authentication"` (each security scheme with its type and where the credential goes, then a table of scopes and the operations that require each, built from the operations' `scopes`). Neither is shown when the snapshot has no such data.
3b. **Client languages.** When a callable item has more than one example language (a generated `curl` request and the `examples` of an `sdk-method` page whose `signature` names the same operation, or examples in several languages on one page), `DocsCodePanel` shows them as tabs labelled by language. The chosen language is stored per viewer in `localStorage` under `docs.codeLanguage` (wrapped in try/catch; the page renders with the first tab when storage is unavailable) and selected on every page that has it.
4. **Generated error catalog and MCP tools.** Each error code and each tool gets an `id` equal to its code or name so the set menu's anchors land on it. Tools render as callable blocks: centre has the description and the input schema's properties; right has a JSON example of the input built by `ReferenceExamples`.
5. **Narrow screens.** Below the breakpoint where `DocsShell` shows its right column (`xl`), each right-column part renders directly after the centre block it belongs to.
6. **Missing parts.** A callable page with no example and no signature shows one column at full width. A generated item with no description shows `Not documented yet` (§6).
7. The trust line (Phase 8b, when merged) stays above both columns. The table of contents is replaced by the code panel on reference pages, as `DocsPageAside` does today.

## Tests

- An `sdk-method` page with two parameters, one nested, renders the nested one indented and shows `required` and `optional` correctly; the signature and the example render in the right column.
- An `endpoint` page renders its method and path in the right column and its errors in the centre; an empty `sideEffects` renders nothing.
- An `sdk-resource` page renders its attributes in the centre and its example on the right; without an example it is one column.
- A generated OpenAPI page with two operations renders two blocks with `id`s equal to their operation ids, and the right column of a `POST` with a JSON example body contains `curl -X POST` and that body.
- An error catalog renders an element whose `id` is each code.
- A generated OpenAPI page whose document has `info.description` and one security scheme renders `introduction` and `authentication` blocks; without them, neither renders.
- With a curl and a TypeScript example, two tabs render; choosing TypeScript and rendering another page selects TypeScript there; with `localStorage` throwing, the first tab renders.
- At a narrow width (component rendered with the narrow layout prop or class used by the existing mobile tests in `docs-mobile.test.tsx`), the code follows its block.

## Verification

```bash
pnpm exec vitest run src/features/docs
pnpm exec eslint src/features/docs
```

## Report

`plans/progressive-documentation-standard/reports/16c-reference-sets-report.md`.

## Confirmed by the orchestrator (2026-11-14, after 16b at `45424fd6`)

- Files exist: `docs-reference.tsx`, `docs-code-panel.tsx`, `docs-api-explorer.tsx`, `docs-shell.tsx` (has `aside`), and `codeExamplesFromFields` in `docs-units.ts`. Describe what each renders today, in three lines each, at the top of your report (the worker does this reading; the orchestrator reviews it).
- The generated OpenAPI renderer does **not** emit an `id` per operation: step 3 adds it. The error catalog renders `id={`error-${code}`}` today (`docs-reference.tsx` ~line 363); the set menu anchors use the plain code, so change the id to equal the code (and keep nothing else depending on the `error-` prefix: grep first).
- Phase 2 is not built: field names are as listed under Context. The trust line (Phase 8b) does not exist yet; skip step 7's trust-line part.
- 16b merged: the set menu (`docs-set-menu.tsx`) links generated operations to `pageKey#anchor`.
