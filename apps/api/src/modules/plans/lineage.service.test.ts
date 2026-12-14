import { afterEach, describe, expect, it, vi } from 'vitest'
import { supersede } from './lineage.service.js'

const fixtures = vi.hoisted(() => ({
  retrievePage: vi.fn(),
  retrieveExecution: vi.fn(),
  validateExecutionAuthor: vi.fn(),
  supersedePlan: vi.fn(),
}))
vi.mock('./plans.service.js', () => ({
  retrievePage: fixtures.retrievePage,
  planLineage: vi.fn(),
}))
vi.mock('./lineage.repository.js', () => ({
  supersedePlan: fixtures.supersedePlan,
}))
vi.mock('../collaboration/index.js', () => ({
  validateExecutionAuthor: fixtures.validateExecutionAuthor,
}))
vi.mock('../delivery/index.js', () => ({
  retrieveExecution: fixtures.retrieveExecution,
}))

afterEach(() => vi.resetAllMocks())
const input = {
  predecessorIds: ['plan_old'],
  targetType: 'project',
  targetId: 'project',
  authorUserId: 'human',
  authorExecutionId: 'execution',
}

describe('plan supersession response', () => {
  it.each([undefined, '  Re-scoped launch  '])(
    'returns the committed lineage and caller attribution (reason %s)',
    async (reason) => {
      fixtures.retrievePage.mockResolvedValue({
        data: { id: 'plan_new', tenantId: 'tenant', projectId: 'project' },
        error: null,
      })
      fixtures.validateExecutionAuthor.mockResolvedValue(null)
      fixtures.retrieveExecution.mockResolvedValue({
        data: {
          runId: 'run',
          harnessKey: 'codex',
          harnessVersion: '1',
          modelProviderKey: 'openai',
          rawModelIdentifier: null,
          modelKey: 'model',
        },
        error: null,
      })
      const provenance = {
        principalUserId: 'human',
        actorKind: 'ai',
        executionId: 'execution',
        runId: 'run',
        submittedVia: {
          harness: 'codex',
          harnessVersion: '1',
          provider: 'openai',
          model: 'model',
        },
      }
      fixtures.supersedePlan.mockResolvedValue({
        lineage: {
          id: 'lineage',
          successorId: 'plan_new',
          predecessorIds: ['plan_old'],
          createdAt: 12n,
          reason: reason?.trim() ?? null,
          provenance: {
            ...provenance,
            draftedBy: null,
            attestation: 'declared',
            source: 'api',
          },
        },
        error: null,
      })
      const result = await supersede('org', 'PROJ', 'plan_new', {
        ...input,
        targetId: 'PROJ',
        reason,
      })
      expect(fixtures.retrievePage).toHaveBeenCalledWith(
        'org',
        'PROJ',
        'plan_new'
      )
      expect(fixtures.supersedePlan).toHaveBeenCalledWith(
        'tenant',
        'project',
        'plan_new',
        expect.objectContaining({ targetId: 'project' }),
        expect.objectContaining(provenance),
        expect.any(BigInt)
      )
      expect(result).toEqual({
        data: {
          object: 'projects.plan-lineage',
          id: 'lineage',
          tenantId: 'tenant',
          projectId: 'project',
          successorId: 'plan_new',
          predecessorIds: ['plan_old'],
          targetType: 'project',
          targetId: 'project',
          reason: reason?.trim() ?? null,
          provenance: expect.objectContaining(provenance),
          createdAt: 12,
        },
        error: null,
      })
    }
  )
})
