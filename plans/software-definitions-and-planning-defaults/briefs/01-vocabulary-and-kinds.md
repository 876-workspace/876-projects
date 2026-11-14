---
size: medium
scopePaths:
  - sdk/src/types/software.ts
  - sdk/src/software-vocabulary.ts
  - sdk/src/software-vocabulary.test.ts
  - sdk/src/guidance/seed.ts
  - scripts/generate-software-vocabulary.ts
  - docs/projects/software-vocabulary.md
  - mcp/src/vocabulary-instructions.test.ts
forbiddenPaths:
  - apps/api
  - sdk/src/vocabulary.ts
  - sdk/src/docs-templates.ts
---

# Phase 1: Vocabulary and kinds

Size: M. Worker: Gemini Flash High. Depends on: nothing. Not split.

## Goal

The SDK defines fifteen Software Entity kinds in five families, a definition for every relation type, the new kind text and the new vocabulary block, and a generated document lists them. Proven by the SDK and MCP tests and the generator check in "Verification".

## Context

Read these files completely before you edit:

- `sdk/src/types/software.ts`, lines 1–80. `SOFTWARE_ENTITY_KINDS` (line 13) is a fourteen-item `as const` array. `SOFTWARE_RELATION_TYPES` (line 32) has ten items. `softwareEntityKindSchema` is `z.enum(SOFTWARE_ENTITY_KINDS)`.
- `sdk/src/software-vocabulary.ts`, all 157 lines. It exports `softwareVocabulary` (an object with one entry per kind, checked by `satisfies Record<SoftwareEntityKind, SoftwareKindDefinition>`), `softwareKindLabel(kind, plural)` and `softwareVocabularyBlock()`.
- `sdk/src/software-vocabulary.test.ts`, all of it.
- `scripts/generate-projects-vocabulary.ts`, all of it. Your new script follows the same shape.
- `sdk/src/guidance/seed.ts`: the entry with `slug: 'projects/progressive-docs'` in the array `guides` (starts near line 227). You change one section of its `body` and its `changeSummary`.
- `plans/software-definitions-and-planning-defaults/guidance/definitions.md`, §2, §3 and §5.
- `plans/software-definitions-and-planning-defaults/guidance/docs.md`, §1.1 only.

The package `@876/projects` resolves `./software-vocabulary` from source through the `projects-source` export condition, so MCP tests see your change without a build. Never run a build.

## Decisions that apply

- **D01**: "A term belongs to one vocabulary. A Project, Goal, Issue or Plan is never a Software Entity."
- **D02**: "Add the kind `business-rule`, placed after `workflow` in `SOFTWARE_ENTITY_KINDS`." "The family is derived from the kind by `softwareKindFamily(kind)`. It is not a column and not an input."
- **D03**: "The stored keys `module` and `area` do not change." Only labels and text change.
- **D06**: "Each relation type gets the one-line definition… No relation type is added or removed."

## Scope

You may change only the files in `scopePaths` above, plus tests that assert the old labels or the old block text. Find those with:

```bash
grep -rn "Product Area\|'Module'\|'Modules'\|softwareKindLabel\|Progressive software understanding" --include=*.ts --include=*.tsx sdk/src mcp/src cli/src src apps/api/src | grep -v node_modules
```

Not in this brief: any file under `apps/api`; page kinds and templates (`sdk/src/docs-templates.ts`, Phases 2 and 9); the data migration (Phase 2); the work vocabulary (`sdk/src/vocabulary.ts`).

## Contracts

After this brief, `sdk/src/software-vocabulary.ts` exports exactly these new names, beside the three it exports today:

```ts
export const SOFTWARE_KIND_FAMILIES = [
  'product',
  'architecture',
  'runtime',
  'contracts',
  'behaviour',
] as const
export type SoftwareKindFamily = (typeof SOFTWARE_KIND_FAMILIES)[number]

export const softwareFamilyVocabulary: Record<
  SoftwareKindFamily,
  { label: string; question: string }
>

export function softwareKindFamily(kind: SoftwareEntityKind): SoftwareKindFamily

export const softwareRelationVocabulary: Record<
  SoftwareRelationType,
  { definition: string }
>

export const SOFTWARE_WORD_TRANSLATIONS: readonly {
  word: string
  means: string
  use: string
}[]

export function generateSoftwareVocabularyDocument(): string
```

`SoftwareRelationType` does not exist yet. Add it to `sdk/src/types/software.ts` directly under `SOFTWARE_RELATION_TYPES`:

```ts
export type SoftwareRelationType = (typeof SOFTWARE_RELATION_TYPES)[number]
```

## Steps

### 1. Add the kind

In `sdk/src/types/software.ts`, insert `'business-rule',` on a new line directly after `'workflow',` in `SOFTWARE_ENTITY_KINDS`. The array then has fifteen items. Add the `SoftwareRelationType` line above. Change nothing else in this file.

Done when: `grep -c "'business-rule'" sdk/src/types/software.ts` prints `2` (the kind, and the existing profile of the same name in `SOFTWARE_PROFILES`).

### 2. Replace the kind text

In `sdk/src/software-vocabulary.ts`, for each of these eleven kinds replace `label`, `definition`, `agentDefinition` and `notToBeConfusedWith` with the text of its block in `guidance/definitions.md` §3.2: `application`, `area`, `subsystem`, `feature`, `module`, `service`, `api-resource`, `workflow`, `integration`, `package`, and the new `business-rule`.

- `singular` and `plural` become `label: { singular, plural }`.
- `notToBeConfusedWith` is a comma-separated list in the guidance; it becomes a string array in the same order.
- Place the `business-rule` entry directly after the `workflow` entry.
- Leave `component`, `data-model`, `worker` and `ui-surface` exactly as they are.

Done when: the object still ends with `} satisfies Record<SoftwareEntityKind, SoftwareKindDefinition>` and has fifteen entries.

### 3. Families

Add below `softwareVocabulary`:

```ts
export const SOFTWARE_KIND_FAMILIES = [
  'product',
  'architecture',
  'runtime',
  'contracts',
  'behaviour',
] as const
export type SoftwareKindFamily = (typeof SOFTWARE_KIND_FAMILIES)[number]

const KIND_FAMILY = {
  application: 'product',
  area: 'product',
  feature: 'product',
  'ui-surface': 'product',
  subsystem: 'architecture',
  module: 'architecture',
  component: 'architecture',
  service: 'runtime',
  worker: 'runtime',
  'api-resource': 'contracts',
  'data-model': 'contracts',
  integration: 'contracts',
  package: 'contracts',
  workflow: 'behaviour',
  'business-rule': 'behaviour',
} satisfies Record<SoftwareEntityKind, SoftwareKindFamily>

export function softwareKindFamily(
  kind: SoftwareEntityKind
): SoftwareKindFamily {
  return KIND_FAMILY[kind]
}
```

Then `softwareFamilyVocabulary`: one entry per family with `label` and `question` from `guidance/definitions.md` §3.1. Each line there is `family: label | question`.

### 4. Relations and translations

Add `softwareRelationVocabulary`: one entry per relation type, `{ definition }`, with the text after the colon on each line of `guidance/definitions.md` §5. Type it `satisfies Record<SoftwareRelationType, { definition: string }>`. Import `SoftwareRelationType` and `SOFTWARE_RELATION_TYPES` from `./types/software.js`.

Add `SOFTWARE_WORD_TRANSLATIONS`: one object per row of the table in `guidance/definitions.md` §2 ("Words that are not terms"), in the same order, with the three columns as `word`, `means`, `use`. Eleven rows.

### 5. The vocabulary block

Rewrite `softwareVocabularyBlock()` so that it returns, joined by blank lines:

1. the two paragraphs of the first `text` fence of `guidance/definitions.md` §3.3 (the heading line, the "Software Entities describe…" paragraph and the "Break software down with five questions…" paragraph);
2. the generated kind list, one line per kind in `SOFTWARE_ENTITY_KINDS` order, in the format it has today: ``- **${label.singular}:** ${definition} ${agentDefinition}``;
3. the heading line from the last `text` fence of §5, then one line per relation type in `SOFTWARE_RELATION_TYPES` order: ``- **${type}:** ${definition}``;
4. the second `text` fence of §3.3 (the word `Rules` and the thirteen numbered rules).

### 6. The generated document

Add `generateSoftwareVocabularyDocument()` to `sdk/src/software-vocabulary.ts`. It returns Markdown built only from the data above:

```ts
export function generateSoftwareVocabularyDocument(): string {
  const families = SOFTWARE_KIND_FAMILIES.map((family) => {
    const kinds = SOFTWARE_ENTITY_KINDS.filter(
      (kind) => softwareKindFamily(kind) === family
    )
      .map((kind) => softwareVocabulary[kind].label.singular)
      .join(', ')
    const { label, question } = softwareFamilyVocabulary[family]
    return `| ${label} | ${question} | ${kinds} |`
  })
  const kinds = SOFTWARE_ENTITY_KINDS.map((kind) => {
    const entry = softwareVocabulary[kind]
    return `| ${entry.label.singular} | \`${kind}\` | ${entry.definition} | ${entry.notToBeConfusedWith.join(', ')} |`
  })
  const relations = SOFTWARE_RELATION_TYPES.map(
    (type) => `| \`${type}\` | ${softwareRelationVocabulary[type].definition} |`
  )
  const words = SOFTWARE_WORD_TRANSLATIONS.map(
    (row) => `| ${row.word} | ${row.means} | ${row.use} |`
  )
  return [
    '## Families',
    '',
    '| Family | Question | Kinds |',
    '| --- | --- | --- |',
    ...families,
    '',
    '## Kinds',
    '',
    '| Kind | Key | Definition | Not to be confused with |',
    '| --- | --- | --- | --- |',
    ...kinds,
    '',
    '## Relations',
    '',
    '| Relation | Definition |',
    '| --- | --- |',
    ...relations,
    '',
    '## Words that are not terms',
    '',
    '| Word | What it means here | Use instead |',
    '| --- | --- | --- |',
    ...words,
  ].join('\n')
}
```

Create `scripts/generate-software-vocabulary.ts`:

```ts
#!/usr/bin/env tsx
/** Repeatable generator for docs/projects/software-vocabulary.md. Prints to stdout. */
import { generateSoftwareVocabularyDocument } from '../sdk/src/software-vocabulary.js'

process.stdout.write(`# Software vocabulary

This document is generated. Do not hand-edit it; edit
\`sdk/src/software-vocabulary.ts\` and regenerate with:

\`\`\`bash
pnpm tsx scripts/generate-software-vocabulary.ts > docs/projects/software-vocabulary.md
\`\`\`

Work terms (Project, Goal, Issue, Plan, Run and the rest) are in
[terminology.md](modern-work-vocabulary/terminology.md). A work term is never a
kind on the Software map.

${generateSoftwareVocabularyDocument()}
`)
```

Run it and write the file:

```bash
pnpm tsx scripts/generate-software-vocabulary.ts > docs/projects/software-vocabulary.md
```

Do not run prettier on the generated file.

### 7. The agent guide

In `sdk/src/guidance/seed.ts`, in the entry `projects/progressive-docs`:

- replace the whole section that starts with `## How to break software down` and ends directly before `## Writing a page` with the text of `guidance/docs.md` §1.1;
- set `changeSummary` to the value given at the top of `guidance/docs.md` §1.

The body is a template literal: write each backtick in the guidance text as `` \` ``. Change no other section.

### 8. Tests

In `sdk/src/software-vocabulary.test.ts` add:

```ts
it('places every kind in one of five families', () => {
  expect(SOFTWARE_ENTITY_KINDS).toHaveLength(15)
  for (const kind of SOFTWARE_ENTITY_KINDS)
    expect(SOFTWARE_KIND_FAMILIES).toContain(softwareKindFamily(kind))
  expect(softwareKindFamily('business-rule')).toBe('behaviour')
  expect(softwareKindFamily('area')).toBe('product')
  expect(softwareKindFamily('subsystem')).toBe('architecture')
})

it('labels the code boundary and the product part differently', () => {
  expect(softwareKindLabel('module')).toBe('Code Module')
  expect(softwareKindLabel('area')).toBe('Product Area')
  expect(softwareVocabulary.module.notToBeConfusedWith).toContain('Product Area')
})

it('defines every relation type', () => {
  expect(Object.keys(softwareRelationVocabulary).sort()).toEqual(
    [...SOFTWARE_RELATION_TYPES].sort()
  )
  for (const entry of Object.values(softwareRelationVocabulary))
    expect(entry.definition.trim()).not.toBe('')
})

it('teaches the five questions and keeps work out of the map', () => {
  const block = softwareVocabularyBlock()
  expect(block).toContain('Break software down with five questions')
  expect(block).toContain('Relations between entities, read from A to B')
  expect(block).toContain('13. Software that several Applications use')
  expect(block).toContain(
    'A Project, Goal, Issue or Plan is work and is never a Software Entity'
  )
})

it('generates a document with every kind, relation and translated word', () => {
  const doc = generateSoftwareVocabularyDocument()
  for (const kind of SOFTWARE_ENTITY_KINDS) expect(doc).toContain(`\`${kind}\``)
  for (const type of SOFTWARE_RELATION_TYPES)
    expect(doc).toContain(`\`${type}\``)
  expect(SOFTWARE_WORD_TRANSLATIONS).toHaveLength(11)
  expect(doc).toContain('| Milestone |')
})
```

Add the imports these tests need. Keep the three existing tests; they must still pass unchanged.

In `mcp/src/vocabulary-instructions.test.ts`, inside the test `serves the manifest-generated vocabulary block on demand, not in server instructions`, add:

```ts
expect(composed).toContain('Break software down with five questions')
```

Update any other test your grep in "Scope" found that asserts an old label or old block text. Do not weaken an assertion; change the expected text to the new text.

## Verification

Run each and record the result:

```bash
pnpm --filter @876/projects exec vitest run src/software-vocabulary.test.ts src/guidance
pnpm --filter @876/projects-mcp exec vitest run src/vocabulary-instructions.test.ts src/software-tools.test.ts
pnpm tsx scripts/generate-software-vocabulary.ts | diff - docs/projects/software-vocabulary.md
cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit
pnpm exec prettier --check sdk/src/types/software.ts sdk/src/software-vocabulary.ts sdk/src/software-vocabulary.test.ts scripts/generate-software-vocabulary.ts
pnpm exec eslint sdk/src/software-vocabulary.ts scripts/generate-software-vocabulary.ts
```

The `diff` must print nothing. If `src/software-tools.test.ts` does not exist in `mcp`, drop it from the command and say so.

Then list, without changing them, every place under `apps/api/src` and `src` that enumerates entity kinds and may need `business-rule`:

```bash
grep -rn "'data-model'" --include=*.ts --include=*.tsx apps/api/src src | grep -v "\.test\." | grep -v generated
```

Put the output under "Notes for the orchestrator".

## Docs

None in this brief beyond the generated document. Phase 11 updates the architecture documents.

## Report

`plans/software-definitions-and-planning-defaults/reports/01-vocabulary-and-kinds-report.md`, using the template in `briefs/00-shared-rules.md` §7.
