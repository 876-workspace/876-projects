---
brief: 07a-folder-parser
status: complete
result: Pure planning folder parser parsePlanningFolder implemented in SDK with complete fixture and unit test coverage.
worker:
  harness: agy
  account: agy2
  model: gemini-3.8-flash-high
  effort: high
started: 2026-11-09T21:10:37Z
ended: 2026-11-09T21:20:00Z
attempt: 1
---

# Phase 7a report: Planning folder parser (SDK, pure)

## Outcome

Complete. `parsePlanningFolder(files)` is implemented in `@876/projects` (`sdk/src/planning-folder.ts`) and exported via the `./planning-folder` package subpath. It parses in-memory folder files into typed structures: plan (`title`, `body`), briefs (with normalized `number`, `letter`, `slug`, `key`, `parentKey`, `parentSections`, `scopePaths`, `forbiddenPaths`, `dependsOn`, `isSharedRules`), decisions (with cleaned `title`, `status`, `supersedes`, and extracted `sections`), reports (with `briefKey`, `status`, `result`, `worker`, `attempt`, `started`, `ended`), attachments, manifest JSON, and descriptive problem records. Front matter is stripped from bodies and parsed using workspace dependency `yaml` (`2.9.1`). All 6 unit tests pass, verifying against the actual `plans/agent-delegation` folder fixture.

## Changes

| Path | Change |
| ---- | ------ |
| `sdk/src/planning-folder.ts` | New pure implementation of `parsePlanningFolder` and exported types (`FolderFile`, `ParsedBrief`, `ParsedDecision`, `ParsedReport`, `ParsedFolder`). |
| `sdk/src/planning-folder.test.ts` | New unit and fixture test suite verifying real `plans/agent-delegation` files, front-matter handling, bad brief names, and problem diagnostics. |
| `sdk/package.json` | Added subpath export `./planning-folder` and pinned `yaml: "2.9.1"` under `dependencies`. |
| `sdk/public-exports.json` | Added `./planning-folder` to `runtimeNeutral`. |

## Contracts added or changed

- Exported function: `parsePlanningFolder(files: readonly FolderFile[]): ParsedFolder` from `@876/projects/planning-folder`.
- Exported types: `FolderFile`, `ParsedBrief`, `ParsedDecision`, `ParsedReport`, `ParsedFolder` from `@876/projects/planning-folder`.
- SDK subpath export: `./planning-folder` in `sdk/package.json` and `sdk/public-exports.json`.

## Decisions taken and deviations

- `yaml` (`2.9.1`) was already a workspace dependency in `mcp/package.json`, so it was added to `sdk/package.json` at version `2.9.1` as directed by the brief.
- Running `pnpm install` updated `pnpm-lock.yaml` to register `yaml` under `@876/projects`.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects exec vitest run src/planning-folder.test.ts` | 6 passed (6) | Observed |
| `pnpm exec eslint sdk/src/planning-folder.ts sdk/src/planning-folder.test.ts` | 0 errors, 0 warnings | Observed |
| `pnpm exec prettier --write sdk/src/planning-folder.ts sdk/src/planning-folder.test.ts sdk/package.json sdk/public-exports.json` | Formatted cleanly | Observed |
| `tsc --noEmit` (SDK) | N/A | Not run (types not checked on this host per rule 4; manual inspection performed for null/undefined, BigInt vs number, and missing await) |

## Out-of-scope edits

| Path | Reason |
| ---- | ------ |
| `pnpm-lock.yaml` | Lockfile updated by pnpm after adding `yaml: 2.9.1` to `sdk/package.json` as instructed by brief 07a. |

## Not done

none

## Notes for the orchestrator

- `parsePlanningFolder` expects relative paths (normalized forward slashes).
- Folders `briefs/` and `chunks/` are parsed as briefs, `decisions/` as decisions, `reports/` matching `*-report.md` as reports, `tools/` is ignored, and other files/folders are captured into `attachments`.
- `chunks/README.md` in `plans/agent-delegation` produces the problem `{ path: 'chunks/README.md', message: 'Brief file name must be NN-slug.md or NNa-slug.md.' }` as expected.

## Orchestrator review (attempt 1)

Verdict: accepted
### Findings
none. `yaml` 2.9.1 matches the version `mcp` already depends on, as the brief requires; the lockfile change is the resulting re-resolution.
Checks: `vitest run src/planning-folder.test.ts src/publication.test.ts` (sdk) — 10 passed — observed
