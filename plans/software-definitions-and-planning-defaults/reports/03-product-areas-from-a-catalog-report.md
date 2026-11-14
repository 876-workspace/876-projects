---
brief: 03-product-areas-from-a-catalog
status: complete
result: Catalog modules initialize Product Areas and overview pages idempotently.
worker:
  harness: codex
  model: GPT-6
attempt: 1
---

# Phase 3 report: Product Areas from a module catalog

## Outcome

`docs_init` accepts a catalog per container and creates an area for each planned application module. Areas belong to the application, preserve the catalog key and optional description, and have repository evidence and an overview stub. Repeating the input reuses existing entities and pages. Modules on non-application containers are reported as skipped.

## How it works now

`docsInitInputSchema` validates the catalog. The MCP tool merges the caller's `names[].modules` with collected manifest, model and route names. `planInit` reserves the container overview stubs first, then area overviews, then detail stubs. `applyPlan` resolves the actual application entity (including an existing path binding), creates each area by key with its parent and attributes, and attaches its page. Areas do not claim the application's path binding.

Before this change, each `names` entry was a strict object with required `container` (1–1024 characters), optional `manifest` (1–1024 characters), and optional `models` and `routes` arrays (up to 300 trimmed, nonempty names of at most 200 characters); at most 200 entries were accepted. The repository plan contained `container`, `name`, `key`, `kind`, `profile`, `anchor` and `stubs`, with no parent, summary or attributes fields. It created seed entities with repository evidence. The plan now adds `parentKey`, `summary` and `attributes` for areas.

## Contracts and decisions

Each names entry accepts up to 100 modules with a lowercase catalog key, label and optional description. Result limits now allow up to 500 entities and 1000 skipped notices. When the 500-stub budget is exhausted, remaining areas are reported as skipped so an area is never created without its required overview. Duplicate planned entity keys are also reported as skipped. Existing entities are reused without modifying them, consistent with container initialization.

## Verification

| Check | Result |
| --- | --- |
| `pnpm --filter @876/projects exec vitest run src/types src/guidance` | 151 passed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/docs/__tests__/docs.init.test.ts` | 11 passed |
| `pnpm --filter @876/projects-mcp exec vitest run src/docs-init-tool.test.ts` | 4 passed |
| MCP `tsc --noEmit` with the specified 2400 MB limit | Passed |
| ESLint on changed TypeScript files | Passed |
| `git diff --check` | Passed |
| `pnpm --filter @876/projects-api boundaries` | Unavailable: the package has no `boundaries` script |

No SDK or API type check, migration, Docker operation, database container, or commit was run. The 876 MCP server is not registered in this Codex session, so work tracking could not be updated through it.

## Orchestrator review (attempt 1)

No findings. Observed: SDK 151, API docs.init 11 and MCP docs-init 4 tests pass; prettier clean; every changed path is in scope; the guide sentence is the only seed change; areas have the application as parent, `moduleKey` attribute, a `repository`-style anchor and one overview stub; non-application containers are skipped with the stated reason; the stub cap is applied after container overviews and before details. Not re-run by me: MCP tsc and eslint (worker reports pass). Limits widened (entities max 500, skipped 1000) are a recorded deviation.

## Fix (attempt 2)

Added the missing top-level `docs_init.names` description, keeping the `modules` parameter description unchanged. Checked `8fc340c5^:mcp/src/docs-init-tool.ts`: that revision has no `names` input parameter or wording to reuse, so the description explains the current catalog input. Verification: `pnpm --filter @876/projects-mcp exec vitest run src/server.test.ts src/docs-init-tool.test.ts` passed (2 files, 13 tests); `pnpm exec prettier --check mcp/src/docs-init-tool.ts` passed. Only the tool file and this report were edited; no commit was made. The 876 MCP server is not registered in this session, so tracker updates were unavailable.
