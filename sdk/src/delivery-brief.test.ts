import { describe, expect, it } from 'vitest'

import {
  formatBrief,
  formatRunHandoff,
  MAX_IMPLEMENTATION_BRIEF_CHARS,
  type BriefInput,
} from './delivery-brief.js'

function briefInput(overrides: Partial<BriefInput> = {}) {
  return {
    issue: {
      identifier: 'PROJ-234',
      title: 'Delivery tracking',
      description: 'Ship the delivery module.',
    },
    run: {
      number: 1,
      title: 'First run',
      status: 'implementing',
      strategy: 'delegated',
      baseBranch: 'main',
      workingBranch: 'feature/delivery',
      targets: ['src/server'],
    },
    steps: [
      {
        id: 'impstp_1',
        key: 'schema',
        title: 'Schema',
        descriptionMarkdown: 'Model the domain.',
        status: 'completed',
        position: 0,
      },
    ],
    briefs: [
      {
        id: 'impbrf_1',
        key: 'schema-brief',
        title: 'Schema brief',
        bodyMarkdown: 'Write the Prisma schema.',
        status: 'dispatched',
        stepId: 'impstp_1',
        scopePaths: ['src/server/prisma'],
        forbiddenPaths: ['apps/console'],
        recommendedCapability: 'prisma-postgres-setup',
        position: 0,
      },
    ],
    decisions: [
      {
        title: 'Use BigInt timestamps',
        decisionMarkdown: 'Unix seconds as BigInt.',
        rationaleMarkdown: 'Matches app conventions.',
        status: 'accepted',
      },
      {
        title: 'Draft idea',
        decisionMarkdown: 'Not yet agreed.',
        rationaleMarkdown: '',
        status: 'proposed',
      },
    ],
    dependencies: [
      {
        fromType: 'brief',
        fromId: 'impbrf_1',
        toType: 'step',
        toId: 'impstp_1',
      },
    ],
    criteria: [
      { description: 'Schema validates', status: 'passed', position: 0 },
    ],
    checks: [
      {
        name: 'typecheck',
        kind: 'typecheck',
        level: 'worker',
        status: 'passed',
        summary: 'Clean.',
      },
    ],
    developmentLinks: [
      {
        kind: 'pull-request',
        url: 'https://example.test/pr/1',
        label: 'PR 1',
        state: 'open',
      },
    ],
    ...overrides,
  }
}

describe('formatBrief provenance', () => {
  const issue = {
    identifier: 'PROJ-234',
    title: 'Injected title',
    description: 'Injected description',
  }
  it('delimits title and description only for untrusted-external provenance', () => {
    const untrusted = formatBrief(
      briefInput({
        issue: { ...issue, descriptionProvenance: 'untrusted-external' },
      })
    )
    expect(untrusted).toContain(
      '<<<untrusted-external>>>\nInjected description\n<<<end-untrusted-external>>>'
    )
    expect(untrusted).toContain(
      '<<<untrusted-external>>>\nInjected title\n<<<end-untrusted-external>>>'
    )
    expect(formatBrief(briefInput({ issue }))).not.toContain('<<<untrusted')
  })
})

describe('formatBrief', () => {
  it('lists report sections by use and no longer prints fixed section names', () => {
    const markdown = formatBrief(briefInput())
    expect(markdown).toContain('- Report sections (required): ')
    expect(markdown).toContain('- Add when relevant: ')
    expect(markdown).toContain(
      '- Use headings that fit the work; the information must be there.'
    )
    expect(markdown).not.toContain('Required sections:')
  })
  it('renders every required section', () => {
    const markdown = formatBrief(briefInput())
    for (const section of [
      '## Objective',
      '## Context',
      '## Accepted Decisions',
      '## Scope',
      '## Read',
      '## Deliver',
      '## Forbidden',
      '## Dependencies',
      '## Acceptance Criteria',
      '## Verification',
      '## Report Contract',
    ])
      expect(markdown).toContain(section)
  })

  it('only includes accepted decisions', () => {
    const markdown = formatBrief(briefInput())
    expect(markdown).toContain('Use BigInt timestamps')
    expect(markdown).not.toContain('Draft idea')
  })

  it('labels the focused brief objective as Objective, never Goal', () => {
    const markdown = formatBrief(
      briefInput({
        focusBriefId: 'impbrf_1',
        briefs: [
          {
            id: 'impbrf_1',
            key: 'schema-brief',
            title: 'Schema brief',
            bodyMarkdown: 'Write the Prisma schema.',
            objective: 'Ship the schema.',
            status: 'dispatched',
            stepId: 'impstp_1',
            scopePaths: ['src/server/prisma'],
            forbiddenPaths: ['apps/console'],
            recommendedCapability: 'prisma-postgres-setup',
            position: 0,
          },
        ],
      })
    )
    expect(markdown).toContain('**Objective:** Ship the schema.')
    expect(markdown).not.toContain('**Goal:**')
  })

  it('bounds output for a large fixture', () => {
    const filler = 'x'.repeat(5000)
    const input = briefInput({
      steps: Array.from({ length: 30 }, (_, index) => ({
        id: `impstp_${index}`,
        key: `step-${index}`,
        title: `Step ${index} ${filler}`,
        descriptionMarkdown: filler,
        status: 'planned',
        position: index,
      })),
      briefs: Array.from({ length: 30 }, (_, index) => ({
        id: `impbrf_${index}`,
        key: `brief-${index}`,
        title: `Brief ${index} ${filler}`,
        bodyMarkdown: filler,
        status: 'ready',
        stepId: null,
        scopePaths: [`path/${index}`],
        forbiddenPaths: [`forbidden/${index}`],
        recommendedCapability: null,
        position: index,
      })),
      criteria: Array.from({ length: 40 }, (_, index) => ({
        description: `Criterion ${index} ${filler}`,
        status: 'pending',
        position: index,
      })),
      checks: Array.from({ length: 20 }, (_, index) => ({
        name: `check-${index}`,
        kind: 'unit-test',
        level: 'worker',
        status: 'pending',
        summary: filler,
      })),
    })
    const markdown = formatBrief(input)
    expect(markdown.length).toBeLessThanOrEqual(MAX_IMPLEMENTATION_BRIEF_CHARS)
    expect(markdown).toContain('## Objective')
  })

  it('renders the exact ## Correction block when correction is present and omits it when absent', () => {
    const withoutCorrection = formatBrief(briefInput())
    expect(withoutCorrection).not.toContain('## Correction')
    expect(withoutCorrection).not.toContain(
      'This is a correction of earlier work on this Brief.'
    )

    const withCorrection = formatBrief(
      briefInput({
        correction: {
          taskId: 'tsk_corr_1',
          description:
            'Add the missing unit test in `sdk/src/delivery-brief.test.ts`.',
          findings: [
            {
              id: 'fnd_1',
              label: 'F01',
              severity: 'major',
              category: 'missing-test',
              title: 'Correction block is not tested',
              description:
                'No unit test asserts the rendered correction block.',
              requirement: 'Test 9 must assert the exact block with toBe.',
              evidence: [
                {
                  kind: 'file',
                  path: 'sdk/src/delivery-brief.test.ts',
                  startLine: 215,
                  endLine: 225,
                },
              ],
            },
          ],
        },
      })
    )

    const correctionSlice = withCorrection.slice(
      withCorrection.indexOf('## Correction')
    )
    expect(correctionSlice).toBe(
      [
        '## Correction',
        '',
        "This is a correction of earlier work on this Brief. Fix only the findings below; the Brief's scope and rules are unchanged.",
        '',
        'F01 (major, missing-test): Correction block is not tested',
        'No unit test asserts the rendered correction block.',
        'Requirement: Test 9 must assert the exact block with toBe.',
        'Evidence: sdk/src/delivery-brief.test.ts:215-225',
        '',
        'Add the missing unit test in `sdk/src/delivery-brief.test.ts`.',
        'When done, report each finding as addressed with the check you ran.',
      ].join('\n')
    )
  })
})

describe('formatRunHandoff', () => {
  it('summarizes open work', () => {
    const markdown = formatRunHandoff(
      briefInput({
        criteria: [
          { description: 'Schema validates', status: 'passed', position: 0 },
          { description: 'Docs written', status: 'pending', position: 1 },
        ],
      })
    )
    expect(markdown).toContain('Open acceptance criteria: 1 of 2')
    expect(markdown).toContain('Drive criterion to passed: Docs written')
  })

  it('bounds output for a large fixture', () => {
    const filler = 'y'.repeat(5000)
    const input = briefInput({
      steps: Array.from({ length: 40 }, (_, index) => ({
        id: `impstp_${index}`,
        key: `step-${index}`,
        title: `Step ${index} ${filler}`,
        descriptionMarkdown: filler,
        status: 'planned',
        position: index,
      })),
      criteria: Array.from({ length: 40 }, (_, index) => ({
        description: `Criterion ${index} ${filler}`,
        status: 'pending',
        position: index,
      })),
    })
    expect(formatRunHandoff(input).length).toBeLessThanOrEqual(
      MAX_IMPLEMENTATION_BRIEF_CHARS
    )
  })
})
