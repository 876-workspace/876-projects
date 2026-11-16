import { describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({
  resolvePhase: vi.fn(),
  issues: vi.fn(),
  decisions: vi.fn(),
  executions: vi.fn(),
  paths: vi.fn(),
}))
vi.mock('../plans/index.js', () => ({ resolvePhase: mocks.resolvePhase }))
vi.mock('../docs/index.js', () => ({ checkUnits: vi.fn() }))
vi.mock('./delivery.phase-docs-draft.repository.js', () => ({
  listIssues: mocks.issues,
  listAcceptedDecisions: mocks.decisions,
  listCompletedExecutions: mocks.executions,
  listChangedPaths: mocks.paths,
}))
import {
  DOCS_DRAFT_MAX_PATHS,
  DOCS_DRAFT_MAX_REPORTS,
  DOCS_DRAFT_MAX_MARKDOWN,
  renderPhaseDocsDraft,
  buildPhaseDocsDraft,
  type PhaseDocsDraftInput,
} from './delivery.phase-docs-draft.js'

const base: PhaseDocsDraftInput = {
  phase: { number: 2, title: 'Schema', objectiveMarkdown: 'Add tables' },
  issues: [{ identifier: 'PROJ-1', title: 'Tables' }],
  decisions: [
    { title: 'Use ids', scope: 'phase', decisionMarkdown: 'Prefixed ids' },
  ],
  reports: ['Added the tables'],
  walkthroughs: [],
  paths: ['apps/api/src/a.ts'],
  pages: {
    covered: [
      {
        path: 'apps/api/src/a.ts',
        units: [{ unitKey: 'module:api:a', title: 'A', stale: true }],
      },
    ],
    open: [
      {
        tier: 'contract',
        label: 'HTTP route',
        suggestedUnitKey: 'endpoint:apps/api/a',
        paths: ['apps/api/src/a.ts'],
      },
    ],
  },
}

describe('renderPhaseDocsDraft', () => {
  it('builds from stored implementation bodies and falls back to the Execution title', async () => {
    mocks.resolvePhase.mockResolvedValue({
      data: {
        tenantId: 'tenant',
        projectId: 'project',
        phase: { ...base.phase, id: 'phase', planId: 'plan', issues: [] },
      },
      error: null,
    })
    mocks.issues.mockResolvedValue([])
    mocks.decisions.mockResolvedValue([])
    mocks.paths.mockResolvedValue([])
    mocks.executions.mockResolvedValue([
      {
        id: 'exec_1',
        runId: 'run',
        reportSummary: 'First summary',
        brief: { title: 'First Brief' },
        sessionTitle: 'Session',
        reports: [{ bodyMarkdown: '## How it works now\nFirst explanation' }],
      },
      {
        id: 'exec_2',
        runId: 'run',
        reportSummary: '',
        brief: null,
        sessionTitle: 'Second session',
        reports: [{ bodyMarkdown: '## Walkthrough\nSecond explanation' }],
      },
    ])
    const result = await buildPhaseDocsDraft('org', 'project', 'plan', 'phase')
    expect(result.error).toBeNull()
    expect(result.data?.markdown).toContain(
      '### First Brief\nFirst explanation'
    )
    expect(result.data?.markdown).toContain(
      '### Second session\nSecond explanation'
    )
    expect(mocks.paths).toHaveBeenCalledWith(
      'tenant',
      ['run'],
      DOCS_DRAFT_MAX_PATHS
    )
  })
  it('places completed report walkthroughs under their Brief titles before changed paths', () => {
    const md = renderPhaseDocsDraft({
      ...base,
      walkthroughs: [
        {
          title: 'Schema Brief',
          bodyMarkdown:
            '## How it works now\nRead schema, then persist.\n## Changes\nTables',
        },
        {
          title: 'API Brief',
          bodyMarkdown: '## Walkthrough\nValidate, then call the repository.',
        },
      ],
    })
    expect(md).toContain(
      '## How it works now\n\n### Schema Brief\nRead schema, then persist.\n\n### API Brief\nValidate, then call the repository.'
    )
    expect(md.indexOf('## How it works now')).toBeLessThan(
      md.indexOf('## Changed paths')
    )
  })

  it('omits the part when reports lack walkthroughs, including headings inside fences', () => {
    expect(
      renderPhaseDocsDraft({
        ...base,
        walkthroughs: [
          {
            title: 'Brief',
            bodyMarkdown:
              '## Outcome\nDone\n```md\n## How it works now\nExample\n```',
          },
        ],
      })
    ).not.toContain('## How it works now')
  })

  it('cuts a long walkthrough at a line end and marks it', () => {
    const md = renderPhaseDocsDraft({
      ...base,
      walkthroughs: [
        {
          title: 'Brief',
          bodyMarkdown: `## Explanation\n${'a'.repeat(99)}\n${'b'.repeat(5900)}`,
        },
      ],
    })
    expect(md).toContain(`${'a'.repeat(99)}\n(cut; read the full report)`)
    expect(md).not.toContain('bbb')
  })

  it('keeps report order and the whole draft bound with an overflow marker', () => {
    const md = renderPhaseDocsDraft({
      ...base,
      walkthroughs: Array.from({ length: 8 }, (_, i) => ({
        title: `Brief ${i}`,
        bodyMarkdown: `## How it works\n${'a'.repeat(99).concat('\n').repeat(39)}`,
      })),
    })
    expect(md.length).toBeLessThanOrEqual(DOCS_DRAFT_MAX_MARKDOWN)
    expect(md).toContain('### Brief 0')
    expect(md).not.toContain('### Brief 7')
    expect(md).toContain(
      '(more reports; read them with projects_read resource execution_report)\n\n## Changed paths'
    )
  })
  it('renders every section', () => {
    const md = renderPhaseDocsDraft(base)
    expect(md).toContain('# Phase 2: Schema')
    expect(md).toContain('Add tables')
    expect(md).toContain('- PROJ-1 Tables')
    expect(md).toContain('Use ids (phase): Prefixed ids')
    expect(md).toContain('- Added the tables')
    expect(md).toContain('- apps/api/src/a.ts: module:api:a (A, stale)')
    expect(md).toContain(
      '- [contract] HTTP route → endpoint:apps/api/a (apps/api/src/a.ts)'
    )
    expect(md).not.toContain('no page covers')
  })

  it('bounds reports and paths', () => {
    const md = renderPhaseDocsDraft({
      ...base,
      reports: Array.from({ length: 9 }, (_, i) => `report-${i}`),
      paths: Array.from({ length: 50 }, (_, i) => `p/${i}.ts`),
      pages: null,
    })
    expect(md.match(/- report-/g)).toHaveLength(DOCS_DRAFT_MAX_REPORTS)
    expect(md.match(/^- p\/\d+\.ts$/gm)).toHaveLength(DOCS_DRAFT_MAX_PATHS)
    expect(md).toContain('No page mapping is available')
  })

  it('handles a phase with no decisions, reports or paths', () => {
    const md = renderPhaseDocsDraft({
      ...base,
      issues: [],
      decisions: [],
      reports: [],
      paths: [],
      pages: null,
    })
    expect(md).toContain('No linked Issues.')
    expect(md).toContain('No accepted decisions.')
    expect(md).toContain('No completed execution reports.')
    expect(md).toContain('No changed paths recorded.')
    expect(md).toContain('no pages to suggest')
  })
})
