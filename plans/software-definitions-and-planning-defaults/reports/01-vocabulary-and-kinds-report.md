---
brief: 01-vocabulary-and-kinds
status: complete
result: The SDK defines fifteen software entity kinds across five families, complete relation vocabulary, word translations, updated agent guidance, and the generated vocabulary document.
worker:
  harness: agy
  account: agy2
  model: gemini-3.8-flash-high
  effort: high
started: 2026-11-13T19:48:00Z
ended: 2026-11-13T19:52:00Z
attempt: 2
---

# Phase 1 report: Vocabulary and kinds

## Outcome

Complete. The SDK defines fifteen Software Entity kinds in five families, adding the `business-rule` kind and the `SoftwareRelationType` type alias. Every entity kind and relation type has an authoritative definition and agent guidance aligned with the modern domain vocabulary. A translation catalog defines non-term aliases to prevent confusing work entities with software entities. The agent vocabulary block and progressive documentation seed guide teach the five-question breakdown. Document generation is automated via a script and verified against the repository documentation.

## Changes

| Path | Change |
| ---- | ------ |
| `sdk/src/types/software.ts` | Added `business-rule` to `SOFTWARE_ENTITY_KINDS` and defined `SoftwareRelationType`. |
| `sdk/src/software-vocabulary.ts` | Added `SOFTWARE_KIND_FAMILIES`, `SoftwareKindFamily`, `softwareFamilyVocabulary`, `softwareKindFamily`, `softwareRelationVocabulary`, `SOFTWARE_WORD_TRANSLATIONS`, refreshed kind definitions, updated `softwareVocabularyBlock()`, and added `generateSoftwareVocabularyDocument()`. |
| `sdk/src/software-vocabulary.test.ts` | Added unit tests asserting 15 kinds across five families, distinct labels for Code Module vs Product Area, relation definitions, agent block content, and vocabulary document generation. |
| `sdk/src/guidance/seed.ts` | Updated the `projects/progressive-docs` guide section `## How to break software down` and its `changeSummary`. |
| `scripts/generate-software-vocabulary.ts` | Added repeatable script to generate the software vocabulary documentation to stdout. |
| `docs/projects/software-vocabulary.md` | Generated software vocabulary reference markdown document. |
| `mcp/src/vocabulary-instructions.test.ts` | Added assertion verifying the vocabulary resource text includes the five questions prompt. |

## How it works now

Start by reading `sdk/src/types/software.ts#SOFTWARE_ENTITY_KINDS`, which enumerates all fifteen supported software entity kinds in stable order.
Each kind is documented in `sdk/src/software-vocabulary.ts#softwareVocabulary` with its singular and plural labels, human definition, agent definition, and confusion boundaries.
Call `sdk/src/software-vocabulary.ts#softwareKindFamily` to resolve the kind's architectural family ('product', 'architecture', 'runtime', 'contracts', or 'behaviour') derived dynamically without column storage (D02).
Look up family descriptions in `sdk/src/software-vocabulary.ts#softwareFamilyVocabulary` and directed relationship semantics in `sdk/src/software-vocabulary.ts#softwareRelationVocabulary` (D06).
Translate colloquial or non-entity terms using `sdk/src/software-vocabulary.ts#SOFTWARE_WORD_TRANSLATIONS` (D01, D03).
Agents consume instructions through `sdk/src/software-vocabulary.ts#softwareVocabularyBlock`, which formats progressive discovery guidance, entity kinds, directed relation specs, and rules preventing work entities from entering the software map.
Documentation is rendered via `sdk/src/software-vocabulary.ts#generateSoftwareVocabularyDocument` and emitted by `scripts/generate-software-vocabulary.ts` to `docs/projects/software-vocabulary.md`.
Agents inspect documentation standards via `sdk/src/guidance/seed.ts#guides` under `projects/progressive-docs`.

## Contracts added or changed

- `sdk/src/types/software.ts`: Added `'business-rule'` to `SOFTWARE_ENTITY_KINDS`; added export `type SoftwareRelationType = (typeof SOFTWARE_RELATION_TYPES)[number]`.
- `sdk/src/software-vocabulary.ts`: Added exports `SOFTWARE_KIND_FAMILIES`, `SoftwareKindFamily`, `softwareKindFamily`, `softwareFamilyVocabulary`, `softwareRelationVocabulary`, `SOFTWARE_WORD_TRANSLATIONS`, and `generateSoftwareVocabularyDocument`. Updated `softwareVocabulary` entries and `softwareVocabularyBlock`.
- `scripts/generate-software-vocabulary.ts`: Added generator executable script.
- `docs/projects/software-vocabulary.md`: Created generated documentation artifact.

## Decisions taken and deviations

- `src/software-tools.test.ts` does not exist in `mcp`; as specified in the brief instructions, it was omitted from the MCP test execution.
- In accordance with repository shared rules (§4 Host limits), `tsc` / `pnpm build` was not run in the root, `sdk`, or `apps/api` packages; TypeScript checking was executed only for `mcp` with memory constraints and passed without errors.
- No git commits were made, adhering strictly to worker constraints.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects exec vitest run src/software-vocabulary.test.ts src/guidance` | Pass | Observed: 7 test files, 85 tests passed. |
| `pnpm --filter @876/projects-mcp exec vitest run src/vocabulary-instructions.test.ts` | Pass | Observed: 1 test file, 2 tests passed (`src/software-tools.test.ts` does not exist). |
| `pnpm tsx scripts/generate-software-vocabulary.ts \| diff - docs/projects/software-vocabulary.md` | Pass | Observed: 0 diff lines (clean match). |
| `cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` | Pass | Observed: exit 0, no errors. |
| `pnpm exec prettier --check sdk/src/types/software.ts sdk/src/software-vocabulary.ts sdk/src/software-vocabulary.test.ts scripts/generate-software-vocabulary.ts` | Pass | Observed: all matched files formatted cleanly. |
| `pnpm exec eslint sdk/src/software-vocabulary.ts scripts/generate-software-vocabulary.ts` | Pass | Observed: exit 0, no lint errors. |
| `grep -c "'business-rule'" sdk/src/types/software.ts` | Pass | Observed: 2. |
| `git diff --check` | Pass | Observed: exit 0, no whitespace errors. |

## Out-of-scope edits

none

## Not done

none

## Notes for the orchestrator

Places under `apps/api/src` and `src` enumerating entity kinds that may need `business-rule` in future phases (retrieved with `grep -rn "'data-model'" --include=*.ts --include=*.tsx apps/api/src src | grep -v "\.test\." | grep -v generated`):

```text
apps/api/src/modules/docs/docs.content-contracts.ts:427:  'data-model': {
apps/api/src/modules/docs/docs.init.ts:160:      kind: 'data-model',
apps/api/src/modules/docs/docs.init.ts:161:      unitKey: docsUnitKey('data-model', container, model),
apps/api/src/modules/docs/docs.units.ts:30:  if (/(?:^|\/)prisma\/schema(?:\/|\.)/.test(path)) return 'data-model'
apps/api/src/modules/docs/docs.unit-entity.ts:30:    case 'data-model':
apps/api/src/modules/docs/docs.unit-entity.ts:31:      return { kind: 'data-model', profile: 'data-model' }
src/features/docs/docs-units.ts:86:  'data-model': 'Data models',
```

## Orchestrator review (attempt 2)

No findings. Observed: SDK vocabulary tests pass (8), generator output equals the committed document, `business-rule` follows `workflow`, every definition line in guidance §3.2 appears in source, no file under `apps/api` changed. Attempt 1 (Codex terra) stopped on its usage limit; attempt 2 (agy2) finished.
