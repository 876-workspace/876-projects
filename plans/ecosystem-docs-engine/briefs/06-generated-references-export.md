# Phase 6: Generated references feed the new components; Markdown export and llms.txt with visibility enforcement

Role: implementer. Model: Gemini Neon xhigh. Owns: the docs generators in `apps/api/src/modules/docs/**` (find them via `DOC_GENERATOR_NAMES` in `sdk/src/doc-generator-contracts.ts`), `sdk/src/doc-generator-contracts.ts` (types only, if needed), the reader's reference components in `src/features/docs/**`, `src/features/docs/docs-markdown.ts`, `src/app/api/projects/[projectId]/docs/markdown/**`, a new `src/app/api/projects/[projectId]/docs/llms.txt/route.ts` (or the Next route form the app uses), and tests next to each.

## Binding spec
`research/docs-engine-spec.md`: §3.1 reference formulas (API resource/object, SDK, CLI, MCP tool, Prisma entity, errors), §4.1 item 5 (Markdown/AI export walks the Markdoc AST; honour `{% visibility %}`), §4.2 #18 (`visibility for=all|humans|agents|maintainers`), and the llms.txt row in §2 (H1, short agent directives, per-section bullets `- [Title](<canonical .md url>): summary`).

## Steps
1. Each generator (OpenAPI, TypeDoc, Prisma entities, errors, MCP tools) emits the fields the §3.1 formula needs, and the reader's continuous reference components (Phase 4) render them with the sticky code panel. Read MCP tool contracts from the existing registry; do not edit `mcp/**`.
2. Markdown export: deterministic, from the Markdoc AST; `for="agents"` and `all` included, `for="humans"` stripped, `for="maintainers"` only for callers with the docs maintainer permission; archived pages never exported; page visibility/tier rules the reader uses also apply.
3. `llms.txt` per project: only pages the caller may read, canonical `.md` links, deterministic order.
4. Tests: one per generator output shape; export visibility matrix (each `for` value × reader/maintainer/anonymous); archived exclusion; llms.txt snapshot.

## Rules
No new dependencies. No `next build`. Do not touch `mcp/**`, `cli/**`, `apps/api/src/modules/guidance/**`, `.876/**`, `.gitignore` (another worker). API tests: `pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts <files>`; web: `pnpm vitest run src/features/docs src/app/api/projects`.
