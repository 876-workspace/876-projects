---
size: small
scopePaths:
  - sdk/src/docs-vocabulary.ts
  - sdk/src/docs-vocabulary.test.ts
  - sdk/package.json
  - sdk/public-exports.json
  - sdk/src/guidance/seed.ts
  - scripts/generate-software-vocabulary.ts
  - docs/projects/software-vocabulary.md
forbiddenPaths:
  - apps/api
  - sdk/src/docs-templates.ts
  - sdk/src/types
---

# Phase 1: Definitions and guide

Size: S. Worker: Gemini Flash High. Depends on: definitions plan Phase 1 merged. Not split.

## Goal

Every documentation mode, audience and status has one definition in the SDK, and the agent guide teaches what a feature is, the three kinds of statement and the interface table. Proven by the SDK tests and the generator check below.

## Confirm first (orchestrator, before launch)

- `scripts/generate-software-vocabulary.ts` and `generateSoftwareVocabularyDocument` exist (definitions plan Phase 1).
- The guide `projects/progressive-docs` in `sdk/src/guidance/seed.ts` has the sections `## How to break software down` and `## Writing a page`, in that order.

## Context

Read these before you edit:

- `sdk/src/types/docs.ts` lines 13–40: `DOCS_PAGE_MODES`, `DocsPageMode`, `DOCS_AUDIENCES`, `DocsAudience`.
- `sdk/src/types/software.ts`: `softwareDocDepthSchema` (`stub`, `outline`, `documented`).
- `sdk/src/software-vocabulary.ts`: the shape of `softwareRelationVocabulary` (a `satisfies Record<…, { definition: string }>` object). Your objects use the same shape.
- `sdk/package.json` and `sdk/public-exports.json`: the entry for `./software-vocabulary`. Your new module gets an entry of the same form.
- `plans/progressive-documentation-standard/guidance/documentation-standard.md` §2.1, §2.2, §4 and §7.

## Decisions that apply

- **D02**: "No key is added, removed or renamed. Each value gets the one-line definition… stored in a new module `sdk/src/docs-vocabulary.ts`."
- **D01**: "There are no layers. Nothing is named, stored or shown as a layer."
- **D03**, **D22**, **D23**: their guide texts are installed verbatim.

## Scope

Only the files in `scopePaths`. Not in this brief: templates, page kinds and `DOCS_INTERFACE_KINDS` (Phase 2); anything in `apps/api`.

## Contracts

`sdk/src/docs-vocabulary.ts` exports:

```ts
export const DOCS_UNIT_STATUSES = ['stub', 'draft', 'verified', 'stale'] as const
export type DocsUnitStatus = (typeof DOCS_UNIT_STATUSES)[number]
export const DOCS_CONFIDENCES = ['observed', 'inferred'] as const
export const DOCS_RULE_STATUSES = ['specified', 'observed', 'undefined'] as const

type Definitions<K extends string> = Record<K, { definition: string }>
export const docsModeVocabulary: Definitions<DocsPageMode>
export const docsAudienceVocabulary: Definitions<DocsAudience>
export const docsUnitStatusVocabulary: Definitions<DocsUnitStatus>
export const docsConfidenceVocabulary: Definitions<(typeof DOCS_CONFIDENCES)[number]>
export const docsRuleStatusVocabulary: Definitions<(typeof DOCS_RULE_STATUSES)[number]>
export const docsEntityDepthVocabulary: Definitions<'stub' | 'outline' | 'documented'>
export function generateDocsVocabularyDocument(): string
```

## Steps

1. **Module.** Create `sdk/src/docs-vocabulary.ts` with the exports above. Each definition is the text after the colon on the matching line of `guidance/documentation-standard.md` §4 (six fenced blocks, in the order: modes, audiences, page statuses, confidence, rule statuses, entity depth). Type each object with `satisfies`.
2. **Document.** `generateDocsVocabularyDocument()` returns Markdown: for each of the six sets, a heading (`## Page modes`, `## Audiences`, `## Page statuses`, `## Confidence`, `## Rule statuses`, `## Entity documentation depth`) and a two-column table `| Value | Meaning |` with one row per key in declaration order, the key in backticks.
3. **Export.** Add the subpath `./docs-vocabulary` to `sdk/package.json` and `sdk/public-exports.json`, copying the `./software-vocabulary` entry and changing the file name.
4. **Generator.** In `scripts/generate-software-vocabulary.ts`, import `generateDocsVocabularyDocument` and print it after `generateSoftwareVocabularyDocument()`, separated by one blank line. Regenerate: `pnpm tsx scripts/generate-software-vocabulary.ts > docs/projects/software-vocabulary.md`. Do not run prettier on the generated file.
5. **Guide.** In `sdk/src/guidance/seed.ts`, entry `projects/progressive-docs`, insert directly after the section `## How to break software down` and before `## Writing a page`, in this order: the text of `guidance/documentation-standard.md` §7, then §2.1, then the heading `## Interfaces by kind of software` followed by the text of §2.2. The body is a template literal: escape each backtick. Change no other section.

## Tests

`sdk/src/docs-vocabulary.test.ts`:

```ts
it('defines every mode, audience and status', () => {
  expect(Object.keys(docsModeVocabulary).sort()).toEqual([...DOCS_PAGE_MODES].sort())
  expect(Object.keys(docsAudienceVocabulary).sort()).toEqual([...DOCS_AUDIENCES].sort())
  expect(Object.keys(docsUnitStatusVocabulary)).toEqual([...DOCS_UNIT_STATUSES])
  for (const set of [docsModeVocabulary, docsAudienceVocabulary, docsUnitStatusVocabulary,
    docsConfidenceVocabulary, docsRuleStatusVocabulary, docsEntityDepthVocabulary])
    for (const entry of Object.values(set)) expect(entry.definition.trim()).not.toBe('')
})
it('never names a layer', () => {
  expect(generateDocsVocabularyDocument()).not.toMatch(/\blayers?\b/i)
})
```

In the test file that covers the guidance seed, add an assertion that the body of `projects/progressive-docs` contains `## What counts as a feature`, `## What it does, the rules it follows, how it is built` and `## Interfaces by kind of software`.

## Verification

```bash
pnpm --filter @876/projects exec vitest run src/docs-vocabulary.test.ts src/guidance
pnpm tsx scripts/generate-software-vocabulary.ts | diff - docs/projects/software-vocabulary.md
pnpm exec prettier --check sdk/src/docs-vocabulary.ts sdk/src/docs-vocabulary.test.ts
pnpm exec eslint sdk/src/docs-vocabulary.ts
```

The `diff` prints nothing.

## Report

`plans/progressive-documentation-standard/reports/01-definitions-and-guide-report.md`, template in `briefs/00-shared-rules.md` §7.

## Confirmed by the orchestrator (2026-11-14, after 16b at `45424fd6`)

- `sdk/src/docs-vocabulary.ts` and `docs-vocabulary.test.ts` **already exist** (Phase 15 created them with `DOCS_KIND_LABELS` and its subpath export). Extend them; do not recreate the file, the export entries or `DOCS_KIND_LABELS`.
- Check the two guide-section names in `sdk/src/guidance/seed.ts` and the vocabulary generator yourself and say in the report what you found.
