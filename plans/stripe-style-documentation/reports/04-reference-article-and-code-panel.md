# Phase 4 report: reference article and code panel

2026-11-16 · worker (Claude Opus) · Brief `briefs/04-reference-article-and-code-panel.md`. Nothing committed. 876 MCP was not used (no Brief id was given): this report replaces `execution_report_submit` and `session_end`.

## Summary

An authored `endpoint` page now reads like Stripe's:

- **Centre:** the title, then a small method and path line (never the title), the summary, the auth sentence, then Parameters grouped Path, Query, Header and Body. After that come Returns per status, Errors (the code and when it happens), and Side effects.
- **Right:** the method and path, a Request block with tabs only for languages that have an example, and a Response block. When there is no response example, the Response block says "No example response yet" and lists the documented status codes. Each block has its own Copy button.
- **No `localhost`** shows unless the example is titled "Local development".
- **No invented host:** with no server URL, requests show the path alone. `https://api.example.com` is gone.

A `data-model` page lists its attributes with type, flags (Nullable, Expandable), description and each enum value's meaning. Its stored example stays on the right.

## Files changed

- `src/features/docs/docs-page-view.ts` (owned):
  - The view gains `lede` (operations, `auth`, `dataScope`), `superseded` (prose replaced by structured params) and `DocsPanelExample` (an example plus `statuses`).
  - New pure helpers: `docsParameterRows`, `docsParameterGroups`, `docsResponseRows`, `docsResponseStatuses`, `docsErrorRows`, `docsEndpointOperations`, `docsOperationAnchor`, `docsEndpointLede`, `isLocalDevelopmentUrl`, `docsContractCurl`, `docsEndpointExamples`.
  - On endpoint pages, `method`, `path`, `operations`, `auth` and `dataScope` leave the blocks and go into `lede`.
- `src/features/docs/components/docs-code-panel.tsx` (owned): rewritten.
  - The stored language is read with `useSyncExternalStore`, with a null server snapshot.
  - Request and Response are separate blocks, each with Copy.
  - "No example response yet" with the status codes.
  - Tabs only for languages whose example has code.
  - Code scrolls inside its own `<pre>`; the panel has `overflow-hidden` and `max-w-full`.
- `src/features/docs/components/docs-reference.tsx` (owned):
  - New `DocsParameterList`, `DocsEndpointCall`, `DocsEndpointAuth` and `DocsReferenceFields`, which renders a reader block's params, body, responses, errors, side effects and data-model attributes, and hands every other field to `DocsFields`.
  - OpenAPI: new `openApiBaseUrl`. It uses the first non-local server, or a local server only when its description says Local development, otherwise nothing. The `api.example.com` fallback is removed. Unlabelled local servers are hidden from the introduction list. Each operation's panel entries carry its response statuses.
- `src/features/docs/components/docs-reference.test.tsx` (owned): one assertion updated. `403` now appears twice: once in Errors and once in the panel's status codes.
- `src/features/docs/components/docs-reference-article.test.tsx` (new, owned): 16 tests over fixtures F1, F1b and F2, plus a data model.
- `src/features/docs/components/docs-data.tsx` (**Phase 2's file**, see Deviations): about 20 lines of hook-up.
- `src/features/docs/docs-markdown.ts` (**not owned**, see Deviations): about 10 lines.

`docs-section-body.tsx` is unchanged. Nothing in it needed to change.

## Decisions applied

D05 (consumed the Phase 2 tiers; reader blocks only), D08, D10 (`endpoint` and `data-model` shapes).

## How it works now

**The endpoint article:**

1. Title.
2. Method and path line: each operation is a list item whose `id` is Phase 3's menu anchor (`op-<method>-<path slug>`), so the menu links for pages with several operations land.
3. Summary.
4. `auth` as stored, with `dataScope` under it in muted text.
5. Blocks in template order: Parameters, Returns, Errors, Side effects, then extra prose sections.
6. "How it's built", closed. It holds `permissions` (detail tier) and any superseded prose.

**Parameters:**

- **Rows** come from `params` (grouped by `in`) and `requestBody`, which may be a JSON schema, a row array, a name-to-type record, or prose.
- **Each row shows:** the name in monospace, the type, "Required" or "Optional", the description, the default, and "Possible values" with each value's meaning. The values can come from `enum`, `values`, `allowedValues` or `options`, stored as an array or a record.
- **Children** come from `children`, `properties`, nested `fields`, `items.properties`, or dotted names. They follow their parent, indented one level deeper.
- **Limits:** at most 200 rows and 8 levels.
- **Group headings** show only when some row says where it is sent.

**Legacy prose:**

- With no structured params, the stored prose renders exactly as before, under its own heading. For F1 that is "Request", with the Zod text.
- With structured params, the prose of the template's Request and Parameters sections moves to How it's built, unchanged. The article then has no Zod text, and the prose is not lost (D02). Copy as Markdown still includes it.

**Errors:** a stored object `{code, when|condition|description}` shows the code in monospace, followed by when it happens. A stored sentence is shown exactly as written. It is never split into columns.

**Code panel:**

- **Which examples show:** an authored example whose code has `localhost`, `127.0.0.1`, `0.0.0.0` or `[::1]` is dropped unless its title says Local development.
- **When there is no curl example**, a page with one operation gets a curl built from its contract: method, path, required query and header parameters as `<name>` placeholders, and the `requestBody.example` if one is stored. There is no Project base URL source (see Gaps), so authored pages use the path alone. F1 shows `curl -X GET '/api/delivery/fleet'`.
- **Response:** the documented example. Without one, "No example response yet" and the status codes from `responses`.

**Language preference:**

- **Storage:** the same key, `docs.codeLanguage`, and the same cross-panel sync event.
- **Hydration:** the server renders the first language; the stored one applies right after hydration. The old code read `localStorage` while rendering, which could make the client's first render differ from the server HTML. That is fixed.

## Checks

| Command | Result | Status |
| ------- | ------ | ------ |
| `pnpm exec vitest run --config vitest.config.ts --maxWorkers=2 src/features/docs "src/app/(app)/projects/[projectId]/docs" src/components/ui/components/markdown.test.tsx src/components/ui/components/markdown-code-block.test.tsx` | 34 files, 226 tests passed | observed |
| Scoped `tsc -p` (temporary config in `/tmp` extending the root tsconfig) over the 7 changed files and the two test files | exit 0, no errors | observed |
| `pnpm exec eslint` on all changed files | clean | observed |
| `pnpm exec prettier --write` on all changed files | formatted | observed |
| Full web `tsc` | — | not run (out of memory on this host) |
| Browser check that the page never scrolls sideways at 390 px | — | not run (Phase 10). Classes asserted only by inspection, not by test |

## Confirm-first answers

- **Rendering today:** as in code map §14. Authored `requestBody` and `responses` used generic `<dl>` and `<pre>`; they now use the parameter list.
- **Base URL:** `integration.json` has no `servers`. The Project has **no configured public API origin field**: `docsProjectConfigSchema` holds only archetypes and category groups. So authored pages always use the path alone. `docsEndpointExamples(fields, stored, baseUrl)` accepts a base URL for when one exists.
- **Highlighter:** `rehype-highlight` is a dependency, but it runs only inside `Markdown`. The code panel still uses a plain `<pre>`. No dependency was added. **Gap:** the panel's code is not highlighted. Wiring `rehype-highlight` (or the `lowlight` it wraps) into the panel would need a direct `lowlight` import, which this Brief did not authorize.

## Deviations

- **`docs-data.tsx` edited (Phase 2's file, committed).** The article and its blocks are rendered there, so the brief's centre article cannot appear without a hook. The changes:
  1. `DocsEndpointCall` under the title;
  2. `DocsEndpointAuth` after the summary;
  3. reader blocks use `DocsReferenceFields`, which hands any other field to `DocsFields` unchanged;
  4. How it's built receives `view.superseded`.

  Nothing in the tiers logic changed.
- **`docs-markdown.ts` edited (not owned).** Moving the lede fields and the superseded prose out of the blocks would have dropped method, path, auth and that prose from Copy as Markdown. Ten lines put them back.
- **The fleet title stays "GET /api/delivery/fleet".** The page detail carries no computed menu label, so the article keeps the stored title (D02). The method and path line is added under it.
- **No TypeScript tab from linked `sdk-method` pages or TypeDoc on authored endpoint pages.** The page detail carries no link to them. Authored `examples` in TypeScript still get a tab, and OpenAPI pages still match `x-sdk-methods`.
- **"Path alone" means the curl uses the path as its URL** (`curl -X GET '/v1/…'`), not that the request block is hidden.

## Needs (files I don't own)

- **Project or API config:** a public API origin per Project, to pass to `docsEndpointExamples` and `openApiBaseUrl`. This needs a new field on `docsProjectConfigSchema` (`sdk/src/types/docs.ts`) and in the API.
- **`src/features/docs/components/docs-mobile.tsx`:** use `docsTieredTocEntries` (Phase 2's note). I did not switch `docsPageTocEntries` to it, because `docs-tiers.ts` imports `docs-page-view.ts`, which would create an import cycle.
- **Page detail or route:** pass the menu item's computed label, so an endpoint page whose title fails the title rules can show the label as its title (brief step 1, "computed label for virtual operations").

## Left

- Syntax highlighting in the code panel (see the gap above).
- The OpenAPI operation centre still says "Not documented yet" when an operation has no description. That is outside this Brief's centre-article steps; I left it unchanged.
