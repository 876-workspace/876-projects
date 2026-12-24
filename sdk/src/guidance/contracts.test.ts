import { describe, expect, it } from 'vitest'
import {
  findTemplate,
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
    const stalePattern =
      /create a new brief only when the assignment itself changes/i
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
