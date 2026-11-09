# Phase 3b: Seed templates, preference texts, the Codex guide and the new defaults

Size: S. Worker: Gemini (agy2). Parent: `briefs/03-information-contracts.md`. Depends on 03a and 02a (accepted).

## Goal

The guidance seed publishes the document templates, the four preference texts, the Codex goal harness guide and the new orchestrator and worker defaults. The MCP never hides templates, harness guides or model guides because of an organization's feature switches. Proven by the SDK and MCP tests below.

## Context

- `sdk/src/guidance/agent-instructions.ts`: `WORKER_INSTRUCTIONS` (line ~25) and `ORCHESTRATOR_INSTRUCTIONS` (line ~35) are template literals; each line is one paragraph.
- `sdk/src/guidance/seed.ts`:
  - arrays `guides`, `defaults`, `cards`, `troubleshooting`, `preferences` (line ~449, one entry `preferences/phase-naming`);
  - `export const systemGuidanceSeed = [...]` maps each array to `{ artifact: guidanceArtifactInputSchema.parse({...}), revision: guidanceRevisionInputSchema.parse({...}) }`. Read lines 440–560.
- `sdk/src/guidance/contracts.ts` (03a): `DOCUMENT_TEMPLATES`, `renderTemplateBody`.
- `sdk/src/guidance/delivery.ts`: `mentionsDisabledFeature`, `filterFeatureInstructions`.
- `mcp/src/guidance-tools.ts`: the card filter `applies` (~149) and three `mentionsDisabledFeature(...)` checks on bodies (~210, ~226, ~274). Each body check has the artifact at hand: `cached.artifact`, `body.artifact`, or the third site's object. Read each site and find the artifact `kind`.
- Texts (copy exactly):
  - `plans/preferences-and-planning-records/guidance/orchestrator-defaults.md` (between the BEGIN/END markers, inside the `text` fence);
  - `guidance/worker-defaults.md` (same);
  - `guidance/preferences.md`;
  - `guidance/harness-guides.md` §`harnesses/codex/goal`.

## Scope

You may change only: `sdk/src/guidance/agent-instructions.ts`, `sdk/src/guidance/seed.ts`, `sdk/src/guidance/delivery.ts`, `sdk/src/guidance/*.test.ts`, `mcp/src/guidance-tools.ts`, `mcp/src/guidance-tools.test.ts` (or the test file that covers it), and tests that assert the old default texts (`grep -rn "Organize before you delegate\|Complete the scope. Investigation alone" --include=*.test.ts sdk mcp apps cli`).

## Steps

1. **Defaults.** Replace the bodies of `WORKER_INSTRUCTIONS` and `ORCHESTRATOR_INSTRUCTIONS` with the texts from the two `guidance/*-defaults.md` files: each line of the fenced text becomes one line of the template literal. Escape backticks if any appear (none should). Do not change anything else in the file.
2. **Preferences.** Replace the `preferences` array in `seed.ts` with the four entries from `guidance/preferences.md` (`preferences/phase-naming`, `preferences/titles`, `preferences/writing-style`, `preferences/brief-detail`), as `{ slug, name, summary, rules }`. The mapping into `systemGuidanceSeed` is unchanged.
3. **Harness guides.** Add after `preferences`:

```ts
const harnessGuides = [
  {
    slug: 'harnesses/codex/goal',
    name: '<from guidance/harness-guides.md>',
    summary: '<from guidance/harness-guides.md>',
    rules: [/* the four rules, exactly */],
    harnesses: ['codex'],
    workIntents: ['implementation', 'verification', 'review', 'documentation'],
  },
]
```

Map it into `systemGuidanceSeed` after `preferences`:

```ts
  ...harnessGuides.map((guide) => ({
    artifact: guidanceArtifactInputSchema.parse({
      slug: guide.slug,
      name: guide.name,
      description: guide.summary,
      kind: 'harness-guide',
    }),
    revision: guidanceRevisionInputSchema.parse({
      bodyMarkdown: [guide.summary, ...guide.rules].join('\n\n'),
      card: { summary: guide.summary, rules: guide.rules },
      enforcement: 'recommended',
      applicability: guidanceApplicabilitySchema.parse({
        harnesses: guide.harnesses,
        workIntents: guide.workIntents,
      }),
      changeSummary: 'Publish the Codex goal harness guide',
    }),
  })),
```

4. **Templates.** Import `DOCUMENT_TEMPLATES` and `renderTemplateBody` from `./contracts.js`, and append:

```ts
  ...DOCUMENT_TEMPLATES.map((template) => ({
    artifact: guidanceArtifactInputSchema.parse({
      slug: `templates/${template.key}`,
      name: template.name,
      description: template.summary,
      kind: 'template',
      scopeType: 'organization',
    }),
    revision: guidanceRevisionInputSchema.parse({
      bodyMarkdown: renderTemplateBody(template),
      card: { summary: template.summary, rules: [] },
      enforcement: 'recommended',
      applicability: guidanceApplicabilitySchema.parse({}),
      changeSummary: 'Publish document template',
    }),
  })),
```

The `scopeType: 'organization'` mirrors the existing preference seed mapping. Check that the preference mapping uses exactly that and match it.

5. **Feature-filter exemption.** In `sdk/src/guidance/delivery.ts` add:

```ts
/** Kinds that describe documents, harnesses or models, not 876 features: never text-filtered. */
export const FEATURE_FILTER_EXEMPT_KINDS: readonly string[] = [
  'template',
  'harness-guide',
  'model-guide',
]
export function featureFilterApplies(kind: string): boolean {
  return !FEATURE_FILTER_EXEMPT_KINDS.includes(kind)
}
```

Export it through the same path as `mentionsDisabledFeature`. In `mcp/src/guidance-tools.ts`:

- The card filter becomes `!featureFilterApplies(card.kind) || (guidanceCardEnabled(card.slug, getFeatures()) && !mentionsDisabledFeature(JSON.stringify(card), getFeatures()))`.
- Each of the three body checks becomes `featureFilterApplies(<artifact>.kind) && mentionsDisabledFeature(<body>, getFeatures())`.

## Tests to write

- SDK seed test (extend the existing seed test file; find it with `ls sdk/src/guidance/*seed*.test.ts`):
  1. `systemGuidanceSeed` contains every `templates/<key>` slug for all 13 templates, with kind `template`.
  2. It contains `harnesses/codex/goal` with kind `harness-guide`, `applicability.harnesses` equal to `['codex']`, and the exact summary.
  3. It contains the four `preferences/*` slugs with exact summaries.
  4. `projects/orchestrator-defaults` body equals `ORCHESTRATOR_INSTRUCTIONS`, and the worker body equals `WORKER_INSTRUCTIONS` (the existing invariant).
  5. `ORCHESTRATOR_INSTRUCTIONS` contains `Every delegated delivery has a runbook and shared rules.`.
  6. Every card is within 120 words (the existing card test may already cover this; make sure it includes the new seeds).
  7. **No seeded text contains a trigger word.** Build the words from fragments so the test file itself never contains them: `const trigger = new RegExp(['ultra' + 'code', 'ultra' + 'think'].join('|'), 'i')`. Assert no artifact name, description, body or card matches.
- `delivery.test.ts`: `featureFilterApplies('template')` is false, and `featureFilterApplies('rule')` is true.
- MCP: with goals disabled, a resolved `harness-guide` card mentioning "goal" is still listed, and a `rule` card mentioning "goal" is still filtered.

## Done when

- `pnpm --filter @876/projects exec vitest run src/guidance` passes. Observed.
- `pnpm --filter @876/projects-mcp exec vitest run <touched test files>` passes. Observed.
- MCP typecheck clean. Observed.

## Not in this brief

API findings (03c). The Gemini model guide (Cloud content, created in Console after Phase 13).

## Report

`plans/preferences-and-planning-records/reports/03b-seeds-and-defaults-report.md`.
