import { describe, expect, it } from 'vitest'
import { planPhaseSchema } from './plan-phases.js'

const basePhase = {
  object: 'projects.plan-phase' as const,
  id: 'pphase_1',
  tenantId: 'ten_1',
  projectId: 'prj_1',
  planId: 'plan_1',
  number: 1,
  name: 'Phase 1',
  title: 'Briefs and context',
  objectiveMarkdown: '',
  status: 'active' as const,
  position: 1,
  issueIds: ['iss_1'],
  createdByUserId: null,
  createdByExecutionId: null,
  createdAt: 1,
  updatedAt: 1,
}

describe('planPhaseSchema', () => {
  it('accepts a phase with optional derived progress', () => {
    const parsed = planPhaseSchema.parse({
      ...basePhase,
      progress: {
        briefs: 4,
        completed: 1,
        failed: 1,
        open: 1,
      },
    })
    expect(parsed.progress).toEqual({
      briefs: 4,
      completed: 1,
      failed: 1,
      open: 1,
    })
  })

  it('accepts a phase without progress', () => {
    const parsed = planPhaseSchema.parse(basePhase)
    expect(parsed.progress).toBeUndefined()
  })
})
