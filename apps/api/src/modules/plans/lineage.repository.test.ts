import type { ActorProvenance } from '@876/projects/contracts'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const tx = vi.hoisted(() => ({
  $queryRaw: vi.fn(),
  plan: { findMany: vi.fn() },
  planAssociation: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
    deleteMany: vi.fn(),
    createMany: vi.fn(),
  },
}))
vi.mock('../../db/index.js', () => ({
  prisma: {
    $transaction: async (work: (value: typeof tx) => unknown) => work(tx),
  },
}))
vi.mock('../issues/index.js', () => ({ recordIssueActivity: vi.fn() }))
vi.mock('./plan-associations.repository.js', () => ({
  validateAssociationTargets: vi.fn().mockResolvedValue(null),
  associationRows: vi.fn().mockReturnValue([]),
}))

import { supersedePlan } from './lineage.repository.js'

const provenance: ActorProvenance = {
  principalUserId: 'original-actor',
  actorKind: 'human',
  submittedVia: {
    harness: null,
    harnessVersion: null,
    provider: null,
    model: null,
  },
  draftedBy: null,
  attestation: 'declared',
  executionId: null,
  runId: null,
  source: 'api',
}
const input = {
  targetId: 'goal',
  targetType: 'goal' as const,
  predecessorIds: ['old'],
}

beforeEach(() => {
  vi.clearAllMocks()
  tx.plan.findMany.mockResolvedValue([{ id: 'new' }, { id: 'old' }])
  tx.planAssociation.findFirst.mockResolvedValue({ planId: 'new' })
  tx.planAssociation.findMany.mockResolvedValue([
    {
      planId: 'new',
      targetId: 'old',
      createdAt: 100n,
      metadata: {
        supersessionId: 'recorded',
        targetType: 'goal',
        targetId: 'goal',
        provenance,
        reason: 'original reason',
      },
    },
  ])
})

describe('Goal plan supersession', () => {
  it('replays the exact current session with its original reason, time and actor without a second write', async () => {
    const result = await supersedePlan(
      'tenant',
      'project',
      'new',
      { ...input, reason: 'retry reason' },
      { ...provenance, principalUserId: 'retry-actor' },
      200n
    )
    expect(result).toMatchObject({
      error: null,
      lineage: {
        id: 'recorded',
        reason: 'original reason',
        createdAt: 100n,
        provenance,
      },
    })
    expect(tx.planAssociation.createMany).not.toHaveBeenCalled()
    expect(tx.planAssociation.deleteMany).not.toHaveBeenCalled()
  })

  it('still rejects using a previously superseded plan or a different successor', async () => {
    tx.planAssociation.findFirst.mockResolvedValue({ planId: 'different' })
    const result = await supersedePlan(
      'tenant',
      'project',
      'new',
      input,
      provenance,
      200n
    )
    expect(result.error).toContain('cannot become current again')
    expect(tx.planAssociation.createMany).not.toHaveBeenCalled()
  })

  it('records the handoff on the Goal without rewriting the predecessor plan or its run', async () => {
    tx.planAssociation.findFirst.mockResolvedValue({ planId: 'old' })
    tx.planAssociation.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ planId: 'old' }])
    const result = await supersedePlan(
      'tenant',
      'project',
      'new',
      input,
      provenance,
      200n
    )
    expect(result).toMatchObject({
      error: null,
      lineage: { successorId: 'new', predecessorIds: ['old'], provenance },
    })
    expect(tx.planAssociation.createMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: [
          expect.objectContaining({
            tenantId: 'tenant',
            projectId: 'project',
            planId: 'new',
            targetId: 'old',
            relation: 'supersedes',
            metadata: expect.objectContaining({
              targetType: 'goal',
              targetId: 'goal',
            }),
          }),
        ],
      })
    )
  })
})
