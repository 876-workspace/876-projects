---
size: small
dependsOn:
  - 01-vocabulary-and-kinds
scopePaths:
  - sdk/src/preferences/catalog.ts
  - sdk/src/preferences/profiles.ts
  - sdk/src/guidance/seed.ts
  - sdk/src/guidance/agent-instructions.ts
  - sdk/src/guidance/contracts.ts
  - mcp/src/vocabulary-instructions.test.ts
forbiddenPaths:
  - apps/api/prisma
  - sdk/src/planning-folder.ts
  - mcp/src/plan-import-tools.ts
---

# Phase 5: Planning folder default and guide

Size: S. Worker: Gemini Flash High. Depends on: Phase 1 committed (both edit `sdk/src/guidance/seed.ts`). Not split.

## Goal

Agents write plans into the repository by default, are told the folder layout and when each folder is needed, and every implementation report must explain the code it produced. Proven by the SDK and MCP tests in "Verification".

## Context

Read these before you edit:

- `sdk/src/preferences/catalog.ts`, lines 52–66: the `definePreference` call with `key: 'planning.repoStorage'`. Its `default` is `'ask'`.
- `sdk/src/preferences/profiles.ts`, all of it: the profile with `key: 'detailed-engineering'` sets `'planning.repoStorage': 'during-work'`.
- `sdk/src/guidance/seed.ts`:
  - the array `const guides = [` (line 19). Each entry is `{ slug, name, summary, changeSummary, body }`, and `body` is a template literal;
  - the entry `slug: 'projects/workflows'` (line 27): its `body` has a paragraph under `## Solo`;
  - the entry `slug: 'projects/progressive-docs'` is the last entry of `guides`.
- `sdk/src/guidance/agent-instructions.ts`: `ORCHESTRATOR_INSTRUCTIONS` is a template literal in which each line is one paragraph. One line starts with `Record each choice that matters as its own Decision`.
- `sdk/src/guidance/contracts.ts`: in `DOCUMENT_TEMPLATES`, the template with `key: 'report-implementation'` has a section `{ key: 'changes', heading: 'Changes', … }` (near line 544) followed by a section with `key: 'contracts'`. `evaluateReport` (line 1033) reports required sections that a report lacks.
- `plans/software-definitions-and-planning-defaults/guidance/planning-records.md`, §1, §2, §3, §4 and §6 only.

## Decisions that apply

- **D10**: "The layout and conditions are served to agents as the guide `projects/planning-folder`, named from the orchestrator defaults and the Solo section of `projects/workflows`."
- **D11**: "The default of `planning.repoStorage` becomes `during-work`… The `detailed-engineering` profile no longer sets it."
- **D14**: "The template `report-implementation` gains a required section after `changes`: key `walkthrough`, heading 'How it works now'."

## Scope

You may change only the files in `scopePaths`, plus tests that assert the old default, the old profile, the number of guides, the number of sections of `report-implementation`, or a complete implementation report fixture. Find them with:

```bash
grep -rln "repoStorage\|detailed-engineering\|report-implementation\|evaluateReport\|systemGuidanceSeed" --include=*.test.ts sdk/src mcp/src cli/src apps/api/src src | grep -v node_modules
```

Not in this brief: the new preference `planning.completenessCheck` (Phase 7); Plan documents and the `plan_import` description (Phase 6); `phase_docs_draft` (Phase 8). Install nothing from `guidance/planning-records.md` §5, §7, §8 or §9.

## Steps

### 1. The default

In `sdk/src/preferences/catalog.ts`, in the `planning.repoStorage` definition:

- change `default: 'ask',` to `default: 'during-work',`;
- replace the `description` string with the text of `guidance/planning-records.md` §4.

Do not change `schema`, `scopes`, `enforced`, `agentVisible`, `agentLabel` or `display`.

### 2. The profile

In `sdk/src/preferences/profiles.ts`, in the `detailed-engineering` profile:

- delete the line `'planning.repoStorage': 'during-work',`;
- replace `description` with the second text of `guidance/planning-records.md` §4.

### 3. The guide

In `sdk/src/guidance/seed.ts`, append a new entry to `guides`, directly after the `projects/progressive-docs` entry:

```ts
  {
    slug: 'projects/planning-folder',
    name: 'Planning folder',
    summary:
      'What to write in plans/<slug>/, when each file is needed, and when to upload it to 876.',
    changeSummary: 'Add the planning folder standard',
    body: `<the body from guidance/planning-records.md §1>`,
  },
```

Copy the body exactly, including the indented tree and the table. It contains no backticks and no `${`; if you find one, stop and report it.

### 4. The Solo sentence

In the same file, in the `projects/workflows` entry, append the sentence of `guidance/planning-records.md` §3 to the end of the paragraph under `## Solo`, on the same line, separated by one space. Write its two double quotes around `plans in repo` as they are, and write no backticks.

### 5. The orchestrator line

In `sdk/src/guidance/agent-instructions.ts`, insert the paragraph of `guidance/planning-records.md` §2 as a new line of `ORCHESTRATOR_INSTRUCTIONS`, directly after the line that starts `Record each choice that matters as its own Decision`. Change no other line.

### 6. The report section

In `sdk/src/guidance/contracts.ts`, in the template `report-implementation`, insert directly after the `changes` section:

```ts
      {
        key: 'walkthrough',
        heading: 'How it works now',
        synonyms: ['Walkthrough', 'How it works', 'Explanation'],
        use: 'required',
        purpose:
          'Explain the code you wrote to someone who will not read it: where it starts, each step in order with its path and function, the rules it applies and where each is enforced, and the first file to read.',
      },
```

Do not add it to any other template. Do not change `RECOVERY_REPORT_SECTIONS`.

### 7. Tests

Update the tests your grep found:

- an assertion that the default of `planning.repoStorage` is `ask` now expects `during-work`;
- an assertion on the `detailed-engineering` values no longer includes `planning.repoStorage`;
- a complete implementation report fixture gains a `## How it works now` section with one sentence of body, placed after `## Changes`;
- a count of guides or of `report-implementation` sections goes up by one.

Add to `sdk/src/preferences/catalog.test.ts`:

```ts
it('writes plans into the repository during work by default', () => {
  const definition = PREFERENCE_CATALOG.find(
    (d) => d.key === 'planning.repoStorage'
  )!
  expect(definition.default).toBe('during-work')
})
```

Add to the test file that covers `evaluateReport` in `sdk/src/guidance/` (it is `contracts.test.ts`):

```ts
it('requires an implementation report to explain how the result works', () => {
  const template = findTemplate('report-implementation')!
  const section = template.sections.find((s) => s.key === 'walkthrough')!
  expect(section.use).toBe('required')
  const keys = template.sections.map((s) => s.key)
  expect(keys.indexOf('walkthrough')).toBe(keys.indexOf('changes') + 1)
})
```

Add to `mcp/src/vocabulary-instructions.test.ts`, in the first test, after the existing `ORCHESTRATOR_INSTRUCTIONS` assertions:

```ts
expect(ORCHESTRATOR_INSTRUCTIONS).toContain(
  'guidance_get("projects/planning-folder")'
)
expect(
  systemGuidanceSeed.some(
    (entry) => entry.artifact.slug === 'projects/planning-folder'
  )
).toBe(true)
expect(workflow).toContain('guidance_get("projects/planning-folder")')
```

Use the import names each test file already has; add an import only when the name is not imported.

## Verification

```bash
pnpm --filter @876/projects exec vitest run src/preferences src/guidance
pnpm --filter @876/projects-mcp exec vitest run src/vocabulary-instructions.test.ts src/preference-tools.test.ts src/guidance-tools.test.ts
pnpm --filter @876/projects-api exec vitest run src/modules/preferences/preferences.service.test.ts
pnpm exec vitest run "src/app/api/preferences/[key]/route.test.ts"
cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit
pnpm exec prettier --check sdk/src/preferences/catalog.ts sdk/src/preferences/profiles.ts sdk/src/guidance/seed.ts sdk/src/guidance/agent-instructions.ts sdk/src/guidance/contracts.ts
```

Then confirm the installed text equals the guidance. For each of the four texts (§1 body, §2 paragraph, §3 sentence, §4 description), copy its first and last eight words and `grep -c` them in the file you installed it in; each must print `1`.

## Docs

None in this brief. Phase 11 updates `docs/architecture/projects-preferences.md`.

## Report

`plans/software-definitions-and-planning-defaults/reports/05-planning-folder-default-and-guide-report.md`, using the template in `briefs/00-shared-rules.md` §7.
