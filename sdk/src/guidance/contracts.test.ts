import { describe, expect, it } from 'vitest'
import {
  DOCUMENT_TEMPLATES,
  REPORT_TEMPLATE_BY_BRIEF_KIND,
  findTemplate,
  renderTemplateBody,
  reportSectionsForKind,
  evaluateReport,
  evaluateDocument,
  extractSections,
} from './contracts.js'
import { systemGuidanceSeed } from './seed.js'
import {
  AGENT_INSTRUCTIONS,
  ORCHESTRATOR_INSTRUCTIONS,
  WORKER_INSTRUCTIONS,
} from './agent-instructions.js'
import {
  briefKindSchema,
  reportContract,
  type BriefKind,
} from '../brief-kind.js'

describe('contracts', () => {
  it('checks only required document sections, with the existing heading and synonym rules', () => {
    const plan = findTemplate('plan')!
    const body = plan.sections
      .filter(
        (section) => section.use === 'required' && section.key !== 'evidence'
      )
      .map((section) => `## ${section.heading}`)
      .join('\n')
    expect(evaluateDocument('plan', body)).toEqual([
      {
        code: 'missing-required',
        sectionKey: 'evidence',
        text: 'Missing: Current evidence.',
      },
    ])
    expect(
      evaluateDocument('plan', `${body}\n## **CURRENT STATE:** (from code)`)
    ).toEqual([])
    expect(
      evaluateDocument('plan', `${body}\n\`\`\`md\n## Evidence\n\`\`\``)
    ).toHaveLength(1)
    expect(
      evaluateDocument('brief', '## Goal\n## Scope', {
        only: ['goal', 'scope'],
      })
    ).toEqual([])
    expect(evaluateDocument('plan', '', { only: ['architecture'] })).toEqual([])
  })
  it('template keys are unique, and every template has at least one required section', () => {
    const keys = DOCUMENT_TEMPLATES.map((t) => t.key)
    expect(new Set(keys).size).toBe(keys.length)
    for (const template of DOCUMENT_TEMPLATES) {
      const required = template.sections.filter((s) => s.use === 'required')
      expect(required.length).toBeGreaterThan(0)
    }
  })

  it('every conditional section has when', () => {
    for (const template of DOCUMENT_TEMPLATES) {
      for (const section of template.sections) {
        if (section.use === 'conditional') {
          expect(section.when).toBeDefined()
          expect(typeof section.when).toBe('string')
          expect(section.when!.length).toBeGreaterThan(0)
        }
      }
    }
  })

  it('REPORT_TEMPLATE_BY_BRIEF_KIND covers all eight Brief kinds, and each value is a template key', () => {
    const kinds: BriefKind[] = [
      'research',
      'design',
      'plan',
      'implementation',
      'review',
      'verification',
      'documentation',
      'other',
    ]
    const templateKeys = new Set(DOCUMENT_TEMPLATES.map((t) => t.key))
    for (const kind of kinds) {
      const templateKey = REPORT_TEMPLATE_BY_BRIEF_KIND[kind]
      expect(templateKey).toBeDefined()
      expect(templateKeys.has(templateKey)).toBe(true)
    }
  })

  it('has a brief and a report template for documentation work', () => {
    expect(briefKindSchema.options).toContain('documentation')
    expect(
      findTemplate('brief-documentation')!.sections.map((s) => s.key)
    ).toEqual([
      'goal',
      'entity',
      'scope',
      'pages',
      'known',
      'verification',
      'report',
    ])
    expect(REPORT_TEMPLATE_BY_BRIEF_KIND.documentation).toBe(
      'report-documentation'
    )
    expect(
      reportSectionsForKind('documentation').sections.map((s) => s.key)
    ).toEqual(['outcome', 'pages', 'unconfirmed', 'questions', 'not-done'])
  })

  it('reports a documentation report that lacks "Questions for a person"', () => {
    const markdown = `# Documentation report

## Outcome
Documented the subsystem.

## Pages published
- billing/overview (overview): complete.

## Could not confirm
None.

## Not done
None.
`
    expect(evaluateReport(markdown, 'documentation')).toEqual([
      {
        code: 'missing-required',
        sectionKey: 'questions',
        text: 'Missing: Questions for a person.',
      },
    ])
  })

  it("renderTemplateBody(findTemplate('decision')!) equals an exact expected string", () => {
    const expected = `# Decision

A Decision records one hard-to-reverse choice as a title and one short paragraph of one to three sentences (context, choice and reason), written only when the choice is hard to reverse, surprising without context and had a real trade-off. Cite it instead of repeating it.

Sections, in order. Use headings that fit the work; the information must be there.

- **Decision** (required): One short paragraph of one to three sentences: the situation, what was chosen (stated so it can be checked), and why. Omit boilerplate headings.
- **Considered options** (optional): Only when an option was close enough that someone might propose it again: each option and why it was not chosen.
- **Consequences** (optional): Only when there is a concrete cost, limit or follow-up nobody would guess from the decision itself.`

    expect(renderTemplateBody(findTemplate('decision')!)).toBe(expected)
  })

  it('requires an implementation report to explain how the result works', () => {
    const template = findTemplate('report-implementation')!
    const section = template.sections.find((s) => s.key === 'walkthrough')!
    expect(section.use).toBe('required')
    const keys = template.sections.map((s) => s.key)
    expect(keys.indexOf('walkthrough')).toBe(keys.indexOf('changes') + 1)
    expect(evaluateReport('', 'implementation')).toContainEqual({
      code: 'missing-required',
      sectionKey: 'walkthrough',
      text: 'Missing: How it works now.',
    })
  })

  it('evaluateReport for implementation with Outcome / Work performed / Changes / Verification / Not done and observed verification rows returns []', () => {
    const markdown = `# Implementation report

## Outcome
Complete. The contract and evaluator are fully implemented.

## Work performed
Added contracts and evaluator in SDK.

## Changes
- sdk/src/guidance/contracts.ts: added.

## How it works now
The evaluator checks the report sections.

## Verification
| Command | Result |
| --- | --- |
| pnpm test | passed (observed) |

## Not done
none.
`
    expect(evaluateReport(markdown, 'implementation')).toEqual([])
  })

  it('synonyms work: Summary / Work / Files by group / Verify / Remaining work returns []', () => {
    const markdown = `# Implementation report

## Summary
Complete.

## Work
All done.

## Files by group
- file.ts: added.

## Walkthrough
The evaluator checks the report sections.

## Verify
| Command | Result |
| --- | --- |
| pnpm test | observed |

## Remaining work
none.
`
    expect(evaluateReport(markdown, 'implementation')).toEqual([])
  })

  it('a missing Follow-up actions gives exactly one missing-required finding with text "Missing: Follow-up actions."', () => {
    const markdown = `# Implementation report

## Summary
Complete.

## Changed files
- file.ts: added.

## How it works now
The evaluator checks the report sections.

## Verification
| Command | Result |
| --- | --- |
| pnpm test | observed |
`
    const findings = evaluateReport(markdown, 'implementation')
    expect(findings).toEqual([
      {
        code: 'missing-required',
        sectionKey: 'not-done',
        text: 'Missing: Follow-up actions.',
      },
    ])
  })

  it('uses code-level guidance sections on Brief and eliminates redundant Work performed on Implementation report', () => {
    const brief = findTemplate('brief')!
    const briefHeadings = brief.sections.map((s) => s.heading)
    expect(briefHeadings).toContain('Objective')
    expect(briefHeadings).toContain('Current code')
    expect(briefHeadings).toContain('Target design')
    expect(briefHeadings).toContain('Patterns to copy')
    expect(briefHeadings).toContain('Tests to write')
    expect(briefHeadings).toContain('Acceptance criteria')
    expect(briefHeadings).not.toContain('Done when')

    const report = findTemplate('report-implementation')!
    const reportHeadings = report.sections.map((s) => s.heading)
    expect(reportHeadings).toContain('Summary')
    expect(reportHeadings).toContain('Changed files')
    expect(reportHeadings).toContain('How it works now')
    expect(reportHeadings).toContain('Follow-up actions')
    expect(reportHeadings).not.toContain('Work performed')
  })

  it('an unknown extra heading gives no finding', () => {
    const markdown = `# Implementation report

## Outcome
Complete.

## Work performed
Done.

## Changes
- file.ts: added.

## How it works now
The evaluator checks the report sections.

## Route audit
All routes clean.

## Verification
| Command | Result |
| --- | --- |
| pnpm test | observed |

## Not done
none.
`
    expect(evaluateReport(markdown, 'implementation')).toEqual([])
  })

  it('a verification section with only a header row gives verification-empty', () => {
    const markdown = `# Implementation report

## Outcome
Complete.

## Work performed
Done.

## Changes
- file.ts: added.

## How it works now
The evaluator checks the report sections.

## Verification
| Command | Result |
| --- | --- |

## Not done
none.
`
    const findings = evaluateReport(markdown, 'implementation')
    expect(findings).toEqual([
      {
        code: 'verification-empty',
        sectionKey: 'verification',
        text: 'Verification lists no checks. Name each check you ran, or say none were run and why.',
      },
    ])
  })

  it('a row without a marker gives verification-unmarked', () => {
    const markdown = `# Implementation report

## Outcome
Complete.

## Work performed
Done.

## Changes
- file.ts: added.

## How it works now
The evaluator checks the report sections.

## Verification
| Command | Result |
| --- | --- |
| pnpm test | passed |

## Not done
none.
`
    const findings = evaluateReport(markdown, 'implementation')
    expect(findings).toEqual([
      {
        code: 'verification-unmarked',
        sectionKey: 'verification',
        text: 'Verification lists a check without "observed", "not run" or "could not run here".',
      },
    ])
  })

  it('kind: "recovery" returns []', () => {
    const markdown = `# Some report
## Missing everything
`
    expect(evaluateReport(markdown, 'recovery')).toEqual([])
  })

  it('reportContract("research") has template: "report-research" and artifactType: "research-sources"', () => {
    const contract = reportContract('research')
    expect(contract.template).toBe('report-research')
    expect(contract.artifactType).toBe('research-sources')
  })

  it('extractSections ignores heading-like lines inside fenced code', () => {
    const markdown = [
      '## Run',
      '',
      '```sh',
      '# install',
      '## not a heading',
      'pnpm install',
      '```',
      '',
      'After the fence.',
      '',
      '## Next',
      '',
      'Other.',
      '',
    ].join('\n')
    expect(extractSections(markdown, ['Run', 'not a heading'])).toEqual([
      {
        heading: 'Run',
        text: '```sh\n# install\n## not a heading\npnpm install\n```\n\nAfter the fence.',
      },
      { heading: 'not a heading', text: null },
    ])
  })

  it('extractSections extracts a found section, returns null for a missing one, and includes nested headings until the same or higher level', () => {
    const markdown = `# Phase 5

## A

First section text.

## B

Intro to B.

### B.1

Nested under B.

## C

Final section.
`
    expect(extractSections(markdown, ['B', 'Missing', 'B.1', 'C'])).toEqual([
      {
        heading: 'B',
        text: 'Intro to B.\n\n### B.1\n\nNested under B.',
      },
      {
        heading: 'Missing',
        text: null,
      },
      {
        heading: 'B.1',
        text: 'Nested under B.',
      },
      {
        heading: 'C',
        text: 'Final section.',
      },
    ])
  })

  it('seeds projects/process and projects/cards/docs-loop without must or required in the process guide', () => {
    const processGuide = systemGuidanceSeed.find(
      (entry) => entry.artifact.slug === 'projects/process'
    )
    const docsLoopCard = systemGuidanceSeed.find(
      (entry) => entry.artifact.slug === 'projects/cards/docs-loop'
    )
    expect(processGuide).toBeDefined()
    expect(docsLoopCard).toBeDefined()
    expect(processGuide!.revision.bodyMarkdown).toContain(
      'Every record here is optional.'
    )
    expect(processGuide!.revision.bodyMarkdown).not.toMatch(
      /\bmust\b|\brequired\b/i
    )
  })

  it('asks the plan and brief documentation sections for the page table', () => {
    const columns =
      '| Page title | Kind | Menu label | Doc set | Group | New or update |'
    const planDocs = findTemplate('plan')!.sections.find(
      (s) => s.key === 'documentation'
    )!
    expect(planDocs.heading).toBe('Documentation')
    expect(planDocs.purpose).toContain(columns)
    for (const key of ['brief', 'brief-small']) {
      const docs = findTemplate(key)!.sections.find((s) => s.key === 'docs')!
      expect(docs.heading).toBe('Pages you write')
      expect(docs.synonyms).toContain('Docs you must publish')
      expect(docs.purpose).toContain(columns)
    }
  })

  it('installs Planning the pages in projects/process', () => {
    const body = systemGuidanceSeed.find(
      (entry) => entry.artifact.slug === 'projects/process'
    )!.revision.bodyMarkdown
    expect(body).toContain(`## Documentation

Decide the pages before the code. In the plan's Documentation section, list each page the work will add or change:

| Page title | Kind | Menu label | Doc set | Group | New or update |`)
    expect(body).toContain(
      'Authentication, permissions, secrets, money, customer emails and messages, and connections to other services: the orchestrator writes or reviews the "How it works", rule and integration pages for these after reading the code.'
    )
    expect(body.indexOf('## Documentation\n')).toBeLessThan(
      body.indexOf('## Documentation, when it is on: read, write, check')
    )
  })

  it('places recommended documentation sections in plan, brief, brief-small and report-implementation withoutcompleteness findings when absent', () => {
    const plan = findTemplate('plan')!
    const planKeys = plan.sections.map((s) => s.key)
    expect(planKeys.indexOf('documentation')).toBe(
      planKeys.indexOf('phases') + 1
    )
    expect(plan.sections.find((s) => s.key === 'documentation')?.use).toBe(
      'recommended'
    )

    const brief = findTemplate('brief')!
    const briefKeys = brief.sections.map((s) => s.key)
    expect(briefKeys.indexOf('docs')).toBe(
      briefKeys.indexOf('verification') - 1
    )
    expect(brief.sections.find((s) => s.key === 'docs')?.use).toBe(
      'recommended'
    )

    const briefSmall = findTemplate('brief-small')!
    const briefSmallKeys = briefSmall.sections.map((s) => s.key)
    expect(briefSmallKeys.indexOf('docs')).toBe(
      briefSmallKeys.indexOf('done-when') + 1
    )
    expect(briefSmall.sections.find((s) => s.key === 'docs')?.use).toBe(
      'recommended'
    )

    const reportImpl = findTemplate('report-implementation')!
    const reportImplKeys = reportImpl.sections.map((s) => s.key)
    expect(reportImplKeys.indexOf('docs')).toBe(
      reportImplKeys.indexOf('walkthrough') + 1
    )
    expect(reportImpl.sections.find((s) => s.key === 'docs')?.use).toBe(
      'recommended'
    )

    const completePlanWithoutDocs = plan.sections
      .filter((section) => section.use === 'required')
      .map((section) => `## ${section.heading}`)
      .join('\n')
    expect(evaluateDocument('plan', completePlanWithoutDocs)).toEqual([])

    const completeReportWithoutDocs = `# Implementation report

## Outcome
Complete.

## Work performed
Implemented the changes.

## Changes
- sdk/src/guidance/contracts.ts: updated.

## How it works now
The evaluator checks required sections only.

## Verification
| Command | Result |
| --- | --- |
| pnpm test | passed (observed) |

## Not done
none.
`
    expect(evaluateReport(completeReportWithoutDocs, 'implementation')).toEqual(
      []
    )
  })

  it('uses one-Brief revision wording instead of stale "Create a new Brief" guidance (Nit 2)', () => {
    const stalePattern = /create a new brief only when the assignment itself changes/i
    expect(AGENT_INSTRUCTIONS).not.toMatch(stalePattern)
    expect(WORKER_INSTRUCTIONS).not.toMatch(stalePattern)
    expect(ORCHESTRATOR_INSTRUCTIONS).not.toMatch(stalePattern)
    expect(ORCHESTRATOR_INSTRUCTIONS).toContain(
      'Edit the Brief to create a new revision when the assignment changes'
    )
    for (const entry of systemGuidanceSeed) {
      expect(entry.revision.bodyMarkdown, entry.artifact.slug).not.toMatch(
        stalePattern
      )
    }
    const orchDefaults = systemGuidanceSeed.find(
      (entry) => entry.artifact.slug === 'projects/orchestrator-defaults'
    )
    expect(orchDefaults?.revision.bodyMarkdown).toContain(
      'Edit the Brief to create a new revision when the assignment changes'
    )
  })
})
