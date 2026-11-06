import { describe, expect, it, vi } from 'vitest'
import type { Prisma } from '../../../db/generated/prisma/client.js'

const reassign = vi.hoisted(() => vi.fn())
vi.mock('../../issues/index.js', () => ({ reassignWorkflowState: reassign }))
import { ensureTeamTriageState } from '../team-workflow.repository.js'

describe('ensureTeamTriageState', () => {
  it('copies inherited states and creates a triage state', async () => {
    const inherited = {
      id: 'old',
      key: 'todo',
      name: 'Todo',
      category: 'unstarted',
      color: '#fff',
      description: null,
      isDefault: true,
      position: 0,
    }
    const workflowState = {
      findMany: vi
        .fn()
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([inherited])
        .mockResolvedValueOnce([{ ...inherited, id: 'new' }])
        .mockResolvedValueOnce([{ key: 'todo' }]),
      createMany: vi.fn(),
      create: vi.fn(),
    }
    const tx = { workflowState } as unknown as Prisma.TransactionClient
    await ensureTeamTriageState(tx, 'tenant', 'team', 10n)
    expect(workflowState.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [expect.objectContaining({ teamId: 'team', key: 'todo' })],
      })
    )
    expect(reassign).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        tenantId: 'tenant',
        teamId: 'team',
        fromStateId: 'old',
      })
    )
    expect(workflowState.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        teamId: 'team',
        key: 'triage',
        category: 'triage',
        isDefault: false,
      }),
    })
  })

  it('does not create another state when triage already exists', async () => {
    const workflowState = {
      findMany: vi
        .fn()
        .mockResolvedValue([{ key: 'triage', category: 'triage' }]),
      createMany: vi.fn(),
      create: vi.fn(),
    }
    const tx = { workflowState } as unknown as Prisma.TransactionClient
    await ensureTeamTriageState(tx, 'tenant', 'team', 10n)
    expect(workflowState.create).not.toHaveBeenCalled()
    expect(workflowState.createMany).not.toHaveBeenCalled()
  })
})
