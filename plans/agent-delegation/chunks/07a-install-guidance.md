# Chunk 07a — Install the guidance texts

Parent brief: `briefs/07-guidance-profiles-and-docs.md` — implement **§A only**.
Depends on: Phase 06 committed.

Files you own: `sdk/src/guidance/**`, `sdk/src/vocabulary.ts`, `docs/projects/modern-work-vocabulary/terminology.md` (regenerated), `mcp/src/vocabulary-instructions.ts`, `mcp/src/card-delivery.ts`, tool description strings named in §A, the guidance and card tests, the API guidance-deliver schema/test if the new trigger needs it.
Not in this chunk: tool profiles, docs other than terminology.

Done when: every row of `guidance/README.md` assigned to Phase 07 is installed verbatim; the `delegation-started` card trigger works; the troubleshooting seed array exists and `syncSeed` drafts it; guidance tests assert the new text; character counts before/after are in the report.

Tests to run: `pnpm --filter @876/projects exec vitest run src/guidance`, MCP guidance/vocabulary tests, `mcp/src/card-delivery` tests, API guidance tests you touched; MCP typecheck.
Report: `reports/07a-install-guidance-report.md`
