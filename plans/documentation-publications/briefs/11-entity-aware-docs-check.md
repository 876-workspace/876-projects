# Docs check based on discovered entities

Issue: PROJ-974 · Plan: Developer documentation publications and source discovery, Phase 11 · Worker: Codex Sol high
Decisions: D05, D08, D09, D10

## Objective

`docs.check` turns changed paths into the exact documentation work: affected entities, create or update, missing template fields, the publication (provisioned when absent), and unrelated gaps that never block.

## Where you work

Worktree `/root/wt/docs-publications`, branch `feat/docs-entity-check` from the integration branch `feat/documentation-publications`. Do not commit; the orchestrator commits after review and opens the PR into the integration branch. Edit `apps/api/src/modules/docs/docs.requirements*.ts`, `docs.check` wiring, `sdk/src/docs-rules.ts`, `sdk/src/types/` for the result shape, `mcp/src/docs-unit-tools.ts`, `apps/api/src/modules/docs/docs.merge.ts`, and tests.

## Current code

- `docs.check` takes `paths`, `noImpact`, `run`, `project`. `docs.requirements.ts` matches paths against `DOCS_RULES` regexes (`sdk/src/docs-rules.ts`), records requirements on the Run, and accepts no-impact reasons for non-contract tiers (`DocsRequirementResolution`).
- `reconcilePostMerge` in `docs.merge.ts` promotes valid Run drafts after merge.

## Target shape

1. Map each changed path to entities by source reference and binding (Phase 4) after running the adapters for the touched containers (Phase 5). Regex rules stay only for kinds discovery does not cover (business rules, permissions, runbooks).
2. Result: `policy` (Phase 3), `affectedEntities`, `requiredChanges[]` (`entityKey`, `action` create, update or verify, `publication` slug and whether it exists, `missingFields`, `template` compact, `reason`), `unrelatedGaps[]` (count and first 20, never blocking), `completionBlocked`.
3. Progressive scope: an affected SDK method also requires its parameter and return `type` entities that have no page, its `implements` endpoint when undocumented, and new `raises` errors. Nothing else.
4. `docs.write` provisions the publication named in a required change when it does not exist (Phase 2 `provisionPublication`).
5. Finalize: run the adapters on the merge commit, then `reconcilePostMerge`; a draft whose entity changed between branch and merge is marked `outdated` instead of promoted.

## Tests

Changing one method in a fixture SDK yields that method, its new types and its endpoint, and nothing else; a missing SDK reference is reported for provisioning; unrelated gaps are listed but `completionBlocked` is false under `required` when the affected entities have drafts. Run only the test files you changed or added (`pnpm vitest run <files>`). No full suite, no repository-wide `tsc`; the orchestrator runs one typecheck at the end of the delivery.

## Out of scope

Issue completion holds and guidance (Phase 12).

## Report

Write `plans/documentation-publications/reports/11-entity-aware-docs-check.md` with Summary, Changes, Changed files, Verification (commands and results), Deviations and Known limitations.
