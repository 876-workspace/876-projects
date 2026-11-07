import { describe, expect, it } from 'vitest'
import {
  DOCS_DRAFT_MAX_PATHS,
  DOCS_DRAFT_MAX_REPORTS,
  renderPhaseDocsDraft,
  type PhaseDocsDraftInput,
} from './delivery.phase-docs-draft.js'

const base: PhaseDocsDraftInput = {
  phase: { number: 2, title: 'Schema', objectiveMarkdown: 'Add tables' },
  issues: [{ identifier: 'PROJ-1', title: 'Tables' }],
  decisions: [
    { title: 'Use ids', scope: 'phase', decisionMarkdown: 'Prefixed ids' },
  ],
  reports: ['Added the tables'],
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
