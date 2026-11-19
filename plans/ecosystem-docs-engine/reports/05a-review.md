# Phase 5a review

**Verdict: fix needed** (no blockers; 2 medium, 4 low). I ran `vitest run src/docs-markdoc` (32 pass), and the API tests `docs.markdoc-validation.test.ts` plus `docs.lint-docs-unit.test.ts` (52 pass). I also ran about 120 probe inputs through `validateMarkdoc`.

Verified OK:
- All 27 spec tags plus `table` exist, with the spec's attributes, required/optional rules, defaults and children.
- Nesting, parent requirements, attribute depth 8, `if`/`else`/`partial`/`slot`, variables and functions, raw HTML, and `style`/`class`/`on*` on tags and on the heading/paragraph/fence/item annotations are all refused.
- Errors name the tag, the line, the problem and the fix.
- `docs.write` refuses with `docs/invalid-markdoc` (422), still stores valid sibling units, and stores valid content byte-for-byte unchanged.
- Only `@markdoc/markdoc` was added to `sdk/package.json`.

## Findings

### F01 — medium — Unknown attributes accepted on non-tag nodes (spec 4.2 "`id` only")
- **Where:** `sdk/src/docs-markdoc/validate.ts` around L1164-1180, the non-tag annotation check.
- **Problem:** Only `style`, `class` and `on*` are rejected on paragraph, heading, item, fence and table annotations. These inputs all return VALID:
  - `Hello {% foo=1 %}`
  - ``​```ts {% foo=1 %}``​``
  - `# H {% data-x="y" %}`

  Spec 4.2 allows only `id` as a global attribute. `schema.test.ts` and `validate.test.ts:1192` claim "unknown attributes on … annotations", but they only test `bogus` on a tag.
- **Fix:**
  1. In the L1164 block, for every non-tag node with `node.attributes` (excluding the internal keys Markdoc sets itself, such as `content`, `language`, `level`, `ordered`, `alignment`, `marker`, `info`, `header`):
     - The forbidden-attribute check must run first.
     - Any remaining annotation attribute other than `id` must emit `{ code: 'unknown-attribute', tag: node.type, line }` with the message `Line N: attribute "X" on "<node.type>" is not supported; remove "X" (only id is allowed in an annotation).`
  2. To tell annotations from internal attributes, read the annotation names from the token or AST `node.annotations` (Markdoc keeps them as `{type:'attribute'|'class'|'id', name, value}`) instead of from `node.attributes`.
  3. Add tests that `Hello {% foo=1 %}` and a fence with `{% foo=1 %}` are refused with `unknown-attribute`, and that `{% #anchor %}` stays valid.

### F02 — medium — Spec 4.1 subpath `@876/projects/docs-markdoc` not provided; the API imports from the SDK root
- **Where:**
  - `sdk/package.json` `exports`
  - `sdk/public-exports.json`
  - `sdk/src/index.ts:924` (`export * from './docs-markdoc/index.js'`)
  - `apps/api/src/modules/docs/docs.content-contracts.ts:1-6`
- **Problem:** Spec 4.1 item 1 says both the API and the web app import from `@876/projects/docs-markdoc`. The root `export *` also leaks generic names into the main SDK surface: `HTTP_METHODS`, `CODE_KINDS`, `STEP_SCOPES`, `ENTITY_KINDS`, `RULE_STATUSES` and others.
- **Fix:**
  1. Add `"./docs-markdoc": { "types": "./dist/docs-markdoc/index.d.ts", "default": "./dist/docs-markdoc/index.js" }` to `sdk/package.json` `exports`. Copy the form of an existing sibling subpath entry (for example `./contracts`) and use the same source and dist layout it uses.
  2. Add `"./docs-markdoc"` to `runtimeNeutral` in `sdk/public-exports.json`.
  3. Delete the `export * from './docs-markdoc/index.js'` line from `sdk/src/index.ts`.
  4. Change the import in `docs.content-contracts.ts` to `from '@876/projects/docs-markdoc'`.
  5. Re-run `src/publication.test.ts`, `src/boundaries.test.ts` and the API docs tests.
  6. If the Brief's owned paths forbid this edit, the orchestrator must do it.

### F03 — low — Lockfile contains unrelated changes
- **Where:** `pnpm-lock.yaml`
- **Problem:** The diff changes the `esbuild` resolution in two lines, in the `vitest` and `@vitest/browser` snapshot keys (`0.27.7` → `0.28.2`). Only the `@markdoc/markdoc` importer line, its package entry and its snapshot entry belong to this change.
- **Fix:** Restore those two lines to their `HEAD` values. Then run `pnpm install --frozen-lockfile` to confirm the lockfile is consistent. If pnpm re-resolves them, report that to the orchestrator instead of forcing it.

### F04 — low — Link and image URL schemes are not validated
- **Where:** `sdk/src/docs-markdoc/validate.ts` (no check exists).
- **Problem:** `[a](javascript:alert(1))` is VALID. The spec doesn't list this, but the Brief says agent-authored DB content must have no script escape hatch.
- **Fix:** In the AST walk, for nodes of type `link` and `image`, read `href` or `src`. If it matches `/^\s*(javascript|data|vbscript):/i`, emit `{ code: 'forbidden-url', tag: node.type, line }` with the message `Line N: link "…" uses a forbidden URL scheme; use an https:, http:, mailto: or relative URL.` Add one test per scheme.

### F05 — low — `callout region` accepts any two uppercase letters
- **Where:** `sdk/src/docs-markdoc/schema.ts:57-60` (`isoCountryCode`), used at L261 (`calloutAttributesSchema`).
- **Problem:** `region="XX"` is VALID, but spec 4.2 requires an ISO country code. The same regex is reused for `rule.regions`, so `ZZ` passes there too.
- **Fix:** Replace the regex with an enum or `Set` of the ISO 3166-1 alpha-2 codes, written out as a constant in `schema.ts` (`Intl.supportedValuesOf` does not list regions) and refine against it in both `isoCountryCode` and `regionCode`, keeping `all` for `regionCode`. Add tests that `XX` is refused and `JM` is accepted.

### F06 — low — DW-08 exemption for Internals/Operations kinds is wider than before, and covers title and summary
- **Where:** `apps/api/src/modules/docs/docs.content-contracts.ts`, `isInternalsOrOperationsPage` and the `if (!isInternalsOrOperationsPage(kind, fields))` DW-08 guard.
- **Problem:** The old guard exempted only `MAINTAINER_KINDS` (module, symbol, runbook). The new guard also skips the whole DW-08 pass for `architecture`, `decision`, `job`, `config`, `metric`, `analytics-report` and internal `endpoint`. That includes `title`, `summary` and `fields`. Spec 4.1 exempts the *prose permissions* on Internals/Operations pages, which is not the same as dropping the check for those kinds. No test pins this behaviour.
- **Fix:** Either confirm in a decision or note that it is intended, or narrow the guard. To narrow it, keep the old `MAINTAINER_KINDS` skip for everything, and apply the new kind set only to the `readerSections` body loop. Always run DW-08 on `title` and `summary`. Add a test for each newly exempted kind showing a path in a section body passes and a path in `title` is refused.

## Noted, not blocking
- `docs/invalid-markdoc` is returned as a bulleted string in `errors[].message`. There is no structured array and no `PROJECTS_ERRORS` entry (the report lists this under "Not done"). If the orchestrator wants a structured list, add `markdocErrors?: {section,line,tag,code,message,fixHint}[]` to the `docsWriteUnitsResultSchema` error item and populate it in `docs.units.repository.ts`.
- `rule` accepts bodies over 45 words. Spec 4.2 says "<=45 word" but names no DW rule, so this is not enforced here.
