---
brief: 06d-cli-collect-and-export
status: complete
result: CLI imports all six supported text extensions, records document IDs, and exports Plan documents to their original paths with byte-preserving round-trip coverage.
worker:
  harness: codex
  account: not exposed by this session
  model: exact model ID not exposed by this session
  effort: not exposed by this session
started: 2026-11-13T23:08:05Z
ended: 2026-11-13T23:14:39Z
attempt: 1
---

# Phase 6d report: CLI collection and export

## Outcome

Complete. Imports collect `.md`, `.txt`, `.json`, `.yaml`, `.yml`, and `.csv` files while retaining the existing exclusions for tools, hidden directories, dependencies, and symlinks. Files over 512 KB are skipped before reading their contents and reported after the import summary. Document counts, skipped-tools counts, and rejection lines come from the shared summary formatter. Import manifests now include the stored documents' kinds and IDs. Export fetches document bodies and writes them unchanged through the existing overwrite protection. All 24 CLI tests, lint, and the bounded CLI type check passed.

## Changes

| Path                                                                                            | Change                                                                                                                                                                                                                                                                 |
| ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cli/src/plans.ts`                                                                              | Collect all supported text extensions using the SDK byte limit; report oversized files; forward document summary fields; populate document manifest entries using SDK reads; export documents through the existing write pipeline.                                     |
| `cli/src/plans.test.ts`                                                                         | Update SDK mocks to the required contract; cover extension selection, the exact byte boundary, avoiding oversized reads, summaries, manifest entries, byte-preserving export and round trips, overwrite protection, failed reads, invalid paths, and tools exclusions. |
| `plans/software-definitions-and-planning-defaults/reports/06d-cli-collect-and-export-report.md` | Record implementation, decisions, and observed verification.                                                                                                                                                                                                           |

## How it works now

1. Start with `cli/src/plans.ts#readFolder`; it sorts and walks the folder using relative forward-slash paths.
2. It retains the existing directory exclusions and accepts the six supported extensions, case-insensitively.
3. It checks file size against `PLAN_DOCUMENT_MAX_BYTES` before reading UTF-8 contents and collects oversized paths separately.
4. `cli/src/plans.ts#plansImportCommand` reads only the root `manifest.json` for `lastImportedAt` and excludes that root file from the request; nested JSON files remain content.
5. The command calls `delivery.planImports.create`, then passes `documents` and `skippedTools` to `formatPlanImportSummary` as its fourth argument.
6. It prints each oversized path with the brief's exact `Not sent: {path}. Larger than 512 KB.` wording after the shared summary.
7. For a stored import with document results, `plans.documents.list` supplies IDs and kinds for the manifest; only submitted paths absent from `notUploaded` receive document entries.
8. Existing dry-run behavior and preservation of the previous import timestamp on conflicts remain in place.
9. `cli/src/plans.ts#plansExportCommand` assembles the folder in the CLI; the API's Markdown export supplies only the Plan body.
10. The command calls `plans.documents.list` and `plans.documents.get` to add each document's unchanged body, kind, ID, and original path to the pending files.
11. It ignores tools directories and rejects invalid relative paths or collisions with generated files before any writes.
12. All document bodies are fetched before writing; the existing `exists:` checks and exit code 3 require `--force` to overwrite, and the writer creates parent directories as needed.

## Contracts added or changed

- `readFolder(dir, baseDir?, oversizedFiles?)`: adds an optional output array containing skipped oversized relative paths; the returned `FolderFile[]` contract remains unchanged.
- Import calls `formatPlanImportSummary(folderName, result.items, result.problems, { documents: result.documents, skippedTools: result.skippedTools })`.
- Import manifests add document-path entries containing `{ kind, id, action: 'unchanged' }`.
- Export uses the existing SDK `plans.documents.list(organizationId, planId)` and `plans.documents.get(organizationId, planId, path)` contracts.
- No public SDK, API, database, or dependency contracts changed.

## Decisions taken and deviations

- Confirmed the existing owners before editing: `readFolder`, `plansImportCommand`, and `plansExportCommand` in `cli/src/plans.ts`.
- Folder export is assembled in the CLI. Scope was trimmed accordingly: neither `plan-export.render.ts` nor `plan-export.assets.ts` required changes.
- The import result contains aggregate document counts but no document IDs or per-document actions. A follow-up list read supplies IDs and kinds; document manifest entries use `unchanged` to describe their synchronized stored state, matching export's manifest convention. Aggregate created/updated/unchanged counts remain exactly as returned by the API.
- A failed document-list read after import returns exit code 1 and preserves the previous manifest. The remote import has already happened and can be repeated.
- New read failures print the API's error message directly. Invalid export paths print the offending path and return exit code 1; no additional user-facing wording was invented.
- Tools are filtered locally and never sent. The summary forwards the API's skipped-tools count as requested; locally excluded tools therefore normally yield a server count of zero.
- The shared rules prohibit MCP use and delegation for this run; neither was used. No commits were made.

## Verification

| Command                                                                                                                         | Result                                                                                        | Observed / not run / could not run here |
| ------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | --------------------------------------- |
| `git status --short && git diff --stat && git branch --show-current`                                                            | Clean starting tree on `feature/software-definitions-and-planning-defaults`.                  | observed                                |
| `free -m`                                                                                                                       | 3900 MB available immediately before the CLI type check, above the 1200 MB threshold.         | observed                                |
| `pnpm exec prettier --write cli/src/plans.ts cli/src/plans.test.ts`                                                             | Both changed code files formatted; exit 0.                                                    | observed                                |
| `pnpm --filter @876/agent-runtime exec vitest run src/plans.test.ts`                                                            | One test file passed; all 24 tests passed; exit 0.                                            | observed                                |
| `pnpm exec eslint cli/src/plans.ts cli/src/plans.test.ts`                                                                       | Passed with no output; exit 0.                                                                | observed                                |
| `cd /root/projects/876-projects/cli && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` | Passed with no diagnostics; exit 0.                                                           | observed                                |
| `git diff --check`                                                                                                              | Passed; exit 0.                                                                               | observed                                |
| `pnpm exec prettier --write plans/software-definitions-and-planning-defaults/reports/06d-cli-collect-and-export-report.md`      | Report formatted; exit 0.                                                                     | observed                                |
| `git diff --check && git status --short && git diff --stat && date -u +%Y-%m-%dT%H:%M:%SZ`                                      | Passed; only the two scoped CLI files and required report are changed.                        | observed                                |
| Root, SDK, and API type checks                                                                                                  | Types not checked on this host, per shared host limits; only CLI code changed.                | not run                                 |
| Live API/database verification                                                                                                  | Not required by this brief; tests use mocked SDK calls and real temporary filesystem folders. | not run                                 |

## Out-of-scope edits

None. The report is the required deliverable in addition to the scoped code and tests.

## Not done

None. No `TODO(guidance)` entries were added.

## Notes for the orchestrator

- The 06c document read methods and the 06b document summary fields are present and used directly; no compatibility fallback was added.
- The round-trip test imports through the CLI, feeds its actual request files through the shared planning-folder parser in the SDK mock, then exports to an empty folder and compares every document's bytes. Fixtures include BOM, Unicode, CRLF, spacing, and a missing final newline.
- The two-document export test verifies document IDs and kinds in the export manifest, preservation of a local edit without `--force`, and exact restoration with `--force`.
- No API, SDK, Prisma, deployment, environment, or harness configuration files were changed.

## Orchestrator review (attempt 1)

Diff read; 24 CLI tests pass (observed). Import sends the wider file set and reports oversized files; export writes stored documents back and rejects unsafe paths.
