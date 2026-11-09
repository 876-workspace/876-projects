# Phase 3a: Contracts, template rendering and the report evaluator (SDK)

Size: S. Worker: Gemini (agy2). Parent: `briefs/03-information-contracts.md`. Depends on nothing in this run (SDK only).

## Goal

`sdk/src/guidance/contracts.ts` holds all document templates and a report evaluator, and `reportContract(kind)` returns semantic sections instead of fixed heading names. Proven by the SDK tests below.

## Context

- `plans/preferences-and-planning-records/guidance/templates.md`: the block between `// BEGIN TEMPLATE DATA` and `// END TEMPLATE DATA`, the `RECOVERY_REPORT_SECTIONS` block, the "Rendered template body" format, and the "Completeness finding texts" table. **Copy all of these exactly.**
- `sdk/src/brief-kind.ts`: `reportContractSchema`, `reportContract`, `RECOVERY_REPORT_CONTRACT_DESCRIPTION`, `BriefKind`. Read the whole file (~70 lines).
- `sdk/src/delivery-brief.ts` lines ~325–335: the `## Report Contract` block with the line `` `- Required sections: ${reportContract(focus?.kind).requiredSections.join('; ')}.` ``.
- `plans/preferences-and-planning-records/guidance/runtime-text.md` §9 gives the replacement lines.
- Find the `contracts` subpath export in `sdk/package.json` (it exports `brief-kind.ts`); you will not need to change it.

## Scope

You may change only:

- `sdk/src/guidance/contracts.ts` (new)
- `sdk/src/guidance/contracts.test.ts` (new)
- `sdk/src/guidance/index.ts` (add `export * from './contracts.js'`)
- `sdk/src/brief-kind.ts`
- `sdk/src/delivery-brief.ts` (only the `## Report Contract` lines)
- existing tests that assert `requiredSections` or the old `- Required sections:` line: `grep -rn "requiredSections\|Required sections" sdk/src apps/api/src mcp/src --include=*.test.ts`

## Steps

1. Create `contracts.ts`:
   - Paste the template data block verbatim, then `RECOVERY_REPORT_SECTIONS` verbatim.
   - Add zod schemas:

```ts
import { z } from 'zod'

export const contractSectionSchema = z.object({
  key: z.string(),
  heading: z.string(),
  synonyms: z.array(z.string()),
  use: z.enum([
    'required',
    'conditional',
    'recommended',
    'optional',
    'disabled',
  ]),
  when: z.string().optional(),
  purpose: z.string(),
})

export const reportFindingSchema = z.object({
  code: z.enum([
    'missing-required',
    'verification-unmarked',
    'verification-empty',
  ]),
  sectionKey: z.string().optional(),
  text: z.string(),
})
export type ReportFinding = z.infer<typeof reportFindingSchema>
```

- `export function findTemplate(key: string): DocumentTemplate | undefined` returns `DOCUMENT_TEMPLATES.find((t) => t.key === key)`.
- `export function renderTemplateBody(template: DocumentTemplate): string`: exactly the format in `templates.md` §"Rendered template body":

```ts
export function renderTemplateBody(template: DocumentTemplate): string {
  const label = (s: ContractSection) =>
    s.use === 'conditional' ? `when ${s.when}` : s.use
  const lines = template.sections
    .filter((s) => s.use !== 'disabled')
    .map((s) => `- **${s.heading}** (${label(s)}): ${s.purpose}`)
  return [
    `# ${template.name}`,
    template.summary,
    'Sections, in order. Use headings that fit the work; the information must be there.',
    lines.join('\n'),
  ].join('\n\n')
}
```

- `export function reportSectionsForKind(kind: BriefKind | 'recovery')`: for `recovery` returns `{ template: 'recovery', sections: RECOVERY_REPORT_SECTIONS }`; otherwise `{ template: REPORT_TEMPLATE_BY_BRIEF_KIND[kind], sections: findTemplate(<that key>)!.sections }`. Import the `BriefKind` **type** from `../brief-kind.js` (type-only import, to avoid a runtime cycle).
- `export function evaluateReport(markdown: string, kind: BriefKind | 'recovery'): ReportFinding[]`:

```ts
const normalize = (text: string) =>
  text
    .toLowerCase()
    .replace(/[:*`_]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

type Heading = { level: number; title: string; line: number }

function headings(markdown: string): Heading[] {
  return markdown.split('\n').flatMap((text, line) => {
    const match = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(text)
    return match
      ? [{ level: match[1]!.length, title: normalize(match[2]!), line }]
      : []
  })
}

function matches(section: ContractSection, title: string) {
  return [section.heading, ...section.synonyms]
    .map(normalize)
    .some(
      (name) =>
        title === name ||
        title.startsWith(`${name} `) ||
        title.startsWith(`${name}(`)
    )
}

export function evaluateReport(
  markdown: string,
  kind: BriefKind | 'recovery'
): ReportFinding[] {
  if (kind === 'recovery') return []
  const { sections } = reportSectionsForKind(kind)
  const found = headings(markdown)
  const lines = markdown.split('\n')
  const findings: ReportFinding[] = []
  for (const section of sections) {
    if (section.use !== 'required') continue
    if (!found.some((h) => matches(section, h.title)))
      findings.push({
        code: 'missing-required',
        sectionKey: section.key,
        text: `Missing: ${section.heading}.`,
      })
  }
  const verification = sections.find(
    (s) => s.key === 'verification' || s.key === 'checks'
  )
  const heading = verification
    ? found.find((h) => matches(verification, h.title))
    : undefined
  if (heading) {
    const next = found.find(
      (h) => h.line > heading.line && h.level <= heading.level
    )
    const body = lines.slice(heading.line + 1, next ? next.line : lines.length)
    const rows = body.filter(
      (l) =>
        /^\s*[-*]\s+\S/.test(l) ||
        (/^\s*\|/.test(l) && !/^\s*\|\s*:?-{2,}/.test(l))
    )
    const checks = rows.filter((l) => !/^\s*\|\s*command\s*\|/i.test(l))
    if (checks.length === 0)
      findings.push({
        code: 'verification-empty',
        sectionKey: verification!.key,
        text: 'Verification lists no checks. Name each check you ran, or say none were run and why.',
      })
    else if (
      checks.some(
        (l) => !/observed|not[ -]run|could[ -]not[ -]run[ -]here/i.test(l)
      )
    )
      findings.push({
        code: 'verification-unmarked',
        sectionKey: verification!.key,
        text: 'Verification lists a check without "observed", "not run" or "could not run here".',
      })
  }
  return findings
}
```

     The finding texts are agent-facing; they equal `templates.md`. The table-header filter drops the first header row (`| Command | …`) and separator rows.

2. **`brief-kind.ts`**: replace `reportContractSchema` and `reportContract` with:

```ts
import {
  contractSectionSchema,
  reportSectionsForKind,
} from './guidance/contracts.js'

export const reportContractSchema = z.object({
  kind: z.union([briefKindSchema, z.literal('recovery')]),
  template: z.string(),
  sections: z.array(contractSectionSchema),
  artifactType: z.literal('research-sources').nullable(),
  description: z.string().optional(),
})

export function reportContract(
  kind: BriefKind | 'recovery' = 'implementation'
) {
  const { template, sections } = reportSectionsForKind(kind)
  return {
    kind,
    template,
    sections: sections.map((s) => ({ ...s, synonyms: [...s.synonyms] })),
    artifactType: kind === 'research' ? ('research-sources' as const) : null,
    ...(kind === 'recovery'
      ? { description: RECOVERY_REPORT_CONTRACT_DESCRIPTION }
      : {}),
  }
}
```

Remove the old `sections` record and `requiredSections` entirely. Keep `RECOVERY_REPORT_CONTRACT_DESCRIPTION` and everything else in the file. If importing `./guidance/contracts.js` from `brief-kind.ts` creates a runtime cycle (contracts imports only a **type** from brief-kind, so it should not), report it.

3. **`delivery-brief.ts`**: replace the `- Required sections:` line with the lines from `runtime-text.md` §9:

```ts
    ...(() => {
      const contract = reportContract(focus?.kind)
      const required = contract.sections.filter((s) => s.use === 'required').map((s) => s.heading)
      const conditional = contract.sections.filter((s) => s.use === 'conditional').map((s) => s.heading)
      return [
        `- Report sections (required): ${required.join('; ')}.`,
        ...(conditional.length ? [`- Add when relevant: ${conditional.join('; ')}.`] : []),
        '- Use headings that fit the work; the information must be there.',
      ]
    })(),
```

Place it where the old line was, inside the same `sections.push(...)` call.

4. Update the tests found by the grep in Scope to the new shape and lines.

## Tests to write

`contracts.test.ts`:

1. Template keys are unique, and every template has at least one `required` section.
2. Every `conditional` section has `when`.
3. `REPORT_TEMPLATE_BY_BRIEF_KIND` covers all seven Brief kinds, and each value is a template key.
4. `renderTemplateBody(findTemplate('decision')!)` equals an exact expected string (write it out in the test).
5. `evaluateReport` for `implementation` with the headings `Outcome / Work performed / Changes / Verification / Not done` and a verification table whose rows say `observed` returns `[]`.
6. Synonyms work: `Summary` / `Work` / `Files by group` / `Verify` / `Remaining work` returns `[]`.
7. A missing `Not done` gives exactly one `missing-required` finding with text `Missing: Not done.`.
8. An unknown extra heading (`## Route audit`) gives no finding.
9. A verification section with only a header row gives `verification-empty`.
10. A row without a marker gives `verification-unmarked`.
11. `kind: 'recovery'` returns `[]`.
12. `reportContract('research')` has `template: 'report-research'` and `artifactType: 'research-sources'`.

## Done when

- `pnpm --filter @876/projects exec vitest run src/guidance/contracts.test.ts src/brief-kind src/delivery-brief` passes (use the test files that exist; list them). Observed.
- `grep -rn "requiredSections" sdk/src apps/api/src mcp/src cli/src src` returns nothing. Observed.

## Not in this brief

Seeds (03b). API findings and MCP printing (03c). The API test for brief context, if it asserts `requiredSections`: update it only if the grep finds it, and list it.

## Report

`plans/preferences-and-planning-records/reports/03a-contracts-and-evaluator-report.md`.
