import { describe, expect, it, vi } from 'vitest'

vi.mock('../../../db/index.js', () => ({ prisma: {} }))
vi.mock('../delivery.service.js', () => ({ resolveEnabledTenant: vi.fn() }))
vi.mock('../../projects/index.js', () => ({ retrieve: vi.fn() }))

const {
  decisionInboxQuerySchema,
  describeDecisionScope,
  describeDecisionAuthor,
} = await import('../delivery.decision-inbox.js')

const none = { run: null, plan: null, phase: null }

describe('decision inbox status filter', () => {
  it('defaults to proposed', () => {
    expect(decisionInboxQuerySchema.parse({}).status).toEqual(['proposed'])
  })
  it('parses a comma-separated list and rejects unknown statuses', () => {
    expect(
      decisionInboxQuerySchema.parse({ status: 'accepted, superseded' }).status
    ).toEqual(['accepted', 'superseded'])
    expect(() => decisionInboxQuerySchema.parse({ status: 'bogus' })).toThrow()
  })
})

describe('decision inbox labels', () => {
  it('labels plan, phase and run scopes', () => {
    expect(
      describeDecisionScope(
        { runId: null, planId: 'pl_1' },
        { ...none, plan: { title: 'Roadmap' } }
      )
    ).toMatchObject({ kind: 'plan', label: 'Roadmap' })
    expect(
      describeDecisionScope(
        { runId: null, planId: 'pl_1', phaseId: 'ph_1' },
        { ...none, phase: { number: 2, title: 'Build' } }
      )
    ).toMatchObject({ kind: 'phase', label: 'Phase 2 · Build' })
    expect(
      describeDecisionScope(
        { runId: 'run_1' },
        {
          ...none,
          run: { number: 1, title: 'r', issue: { identifier: 'ENG-4' } },
        }
      )
    ).toMatchObject({ kind: 'run', label: 'ENG-4', runId: 'run_1' })
  })

  it('names the execution author and harness, or the user', () => {
    expect(
      describeDecisionAuthor(
        { createdByUserId: null, createdByExecutionId: 'exe_1' },
        { sessionTitle: 'Plan the API', role: 'worker', harnessKey: 'codex' }
      )
    ).toMatchObject({
      kind: 'execution',
      label: 'Plan the API',
      harnessKey: 'codex',
    })
    expect(
      describeDecisionAuthor(
        { createdByUserId: 'usr_1', createdByExecutionId: null },
        null
      )
    ).toMatchObject({ kind: 'user' })
  })
})
