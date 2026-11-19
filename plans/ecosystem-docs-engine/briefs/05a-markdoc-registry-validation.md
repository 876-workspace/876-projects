# Phase 5a: Markdoc tag registry and validation in docs.write

Role: implementer. Model: Gemini Neon xhigh. Owns: `sdk/package.json` dependency line and `pnpm-lock.yaml` for that one package, new `sdk/src/docs-markdoc/**` (schema, parse, validate, tests), the export lines for it in `sdk/src/index.ts` (append only), the docs.write validation path in `apps/api/src/modules/docs/**` (find where `docs.write` validates content; do not touch `docs.project-config*` or `docs.archive*`), and tests next to each.

## Binding spec
`research/docs-engine-spec.md` §4 (4.1 pipeline, validation and interoperability; 4.2 the complete tag registry) is the specification, under D03 (Markdoc, allowlisted tags, not MDX). Implement every tag in 4.2 with its attributes, required/optional rules, nesting rules and the DW-* checks named there. Add `@markdoc/markdoc` (latest stable) as a dependency of `sdk/package.json` only, with `pnpm --filter @876/projects add @markdoc/markdoc`; this is the only dependency you may add, and the lockfile change is yours. Do not build a parser of your own.

## Rules
- Validation errors teach: each names the tag, the line, what is wrong and the exact fix, in one plain sentence. Unknown tags, forbidden attributes (`style`, `on*`) and raw HTML are refused.
- `docs.write` refuses invalid Markdoc with error code `docs/invalid-markdoc` and the list of teaching errors; valid content is stored unchanged.
- Rendering components are NOT in this Brief (Phase 5b). Another worker is in `apps/api/src/modules/delivery/**`, `plans/**`, `workflows/**`, `cli/**` and existing `sdk/src` files: do not touch them.

## Done when
Unit tests for every tag (valid, each invalid case), the teaching message format, and the docs.write refusal; `pnpm --filter @876/projects exec vitest run src/docs-markdoc` and the API docs tests pass; typecheck shows no errors in your files.
