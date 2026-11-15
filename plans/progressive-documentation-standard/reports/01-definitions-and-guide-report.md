---
brief: 01-definitions-and-guide
status: complete
result: Added documentation vocabulary and the requested guide sections; the prescribed tsx CLI is blocked by sandbox IPC permissions.
worker:
  harness: codex
  account: unknown
  model: GPT-6
  effort: unknown
started: 2026-11-14T18:40:00Z
ended: 2026-11-14T18:43:40Z
attempt: 1
---

# Phase 1 report: Definitions and guide

## Outcome

The SDK defines the six documentation vocabulary sets and generates their Markdown tables. The progressive documentation guide includes the supplied feature, statement and interface guidance. The existing vocabulary export and kind labels were retained. The prescribed tsx CLI cannot open its IPC socket in this sandbox; Node's tsx import mode generated and verified identical output.

## Changes

| Path | Change |
| ---- | ------ |
| sdk/src/docs-vocabulary.ts | Added typed definitions, status constants and Markdown generator. |
| sdk/src/docs-vocabulary.test.ts | Added vocabulary coverage and terminology checks. |
| sdk/src/guidance/seed.ts | Inserted the three prescribed guide sections. |
| sdk/src/guidance/resolver.test.ts | Checked the guide contains those sections. |
| scripts/generate-software-vocabulary.ts | Appended generated documentation vocabulary. |
| docs/projects/software-vocabulary.md | Regenerated vocabulary document. |

## How it works now

Start at `sdk/src/docs-vocabulary.ts`: six typed records define the values and meanings.
`generateDocsVocabularyDocument` renders them in declaration order as Markdown tables.
`scripts/generate-software-vocabulary.ts` appends those tables to the software vocabulary.
`sdk/src/guidance/seed.ts` supplies the three additional sections to the progressive docs guide.
The existing package subpath exposes the module.

## Contracts added or changed

`DOCS_UNIT_STATUSES`, `DocsUnitStatus`, `DOCS_CONFIDENCES`, `DOCS_RULE_STATUSES`, `docsModeVocabulary`, `docsAudienceVocabulary`, `docsUnitStatusVocabulary`, `docsConfidenceVocabulary`, `docsRuleStatusVocabulary`, `docsEntityDepthVocabulary`, `generateDocsVocabularyDocument(): string`.

## Decisions taken and deviations

The module, kind labels and subpath already existed, so they were extended. The generator and `generateSoftwareVocabularyDocument` exist. The two guide sections existed in the required order. The existing guide test file was modified as explicitly requested in the Tests section, although it was omitted from scopePaths. The sandbox prohibits the tsx CLI socket; Node's tsx import mode was used for generation and an equivalent diff.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects exec vitest run src/docs-vocabulary.test.ts src/guidance` | 7 files, 83 tests passed | Observed |
| `pnpm tsx scripts/generate-software-vocabulary.ts > docs/projects/software-vocabulary.md` | EPERM opening /tmp/tsx-0 IPC socket | Could not run here |
| `pnpm tsx scripts/generate-software-vocabulary.ts | diff - docs/projects/software-vocabulary.md` | Failed due to the same IPC restriction | Could not run here |
| `node --import tsx scripts/generate-software-vocabulary.ts > docs/projects/software-vocabulary.md` | Passed | Observed |
| `node --import tsx scripts/generate-software-vocabulary.ts | diff - docs/projects/software-vocabulary.md` | Passed, no output | Observed |
| `pnpm exec prettier --check sdk/src/docs-vocabulary.ts sdk/src/docs-vocabulary.test.ts` | Passed | Observed |
| `pnpm exec eslint sdk/src/docs-vocabulary.ts` | Passed | Observed |

## Out-of-scope edits

`sdk/src/guidance/resolver.test.ts`: expressly required by the brief's Tests section.

## Not done

The exact tsx CLI generation and diff require an environment that permits its IPC socket.

## Notes for the orchestrator

The guide's pre-existing breakdown section says “layer”; the brief instructed changing no other section. The newly generated vocabulary does not use that term.

## Orchestrator review (attempt 1)

No findings. Re-run by the orchestrator (observed): `vitest run src/docs-vocabulary.test.ts src/guidance` 7 files / 83 passed; `node --import tsx scripts/generate-software-vocabulary.ts | diff - docs/projects/software-vocabulary.md` prints nothing (the `pnpm tsx` form cannot open its IPC socket in this sandbox); the installed text of §2.1, §2.2 and §7 matches `guidance/documentation-standard.md` line for line. Not run: type-checks (host OOM).
