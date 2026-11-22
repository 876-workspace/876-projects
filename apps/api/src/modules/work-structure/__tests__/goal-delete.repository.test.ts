import { beforeEach, describe, expect, it, vi } from 'vitest'

const { prismaMock, issueTxMock, createIssueTransactionMock } = vi.hoisted(
  () => {
    const issueTx = {
      retrieveIssueForUpdate: vi.fn(),
      updateIssue: vi.fn(),
      createEvent: vi.fn(),
    }
    const txClient = {
      $executeRaw: vi.fn(async () => 1),
      $queryRaw: vi.fn(),
      goal: {
        findFirst: vi.fn(),
        updateMany: vi.fn(),
        update: vi.fn(),
      },
      issue: {
        findMany: vi.fn(),
      },
      taskList: {
        updateMany: vi.fn(),
      },
    }
    return {
      issueTxMock: issueTx,
      createIssueTransactionMock: vi.fn(() => issueTx),
      prismaMock: {
        ...txClient,
        $transaction: vi.fn(
          async (cb: (tx: Partial<typeof txClient>) => Promise<unknown>) =>
            cb(txClient)
        ),
      },
    }
  }
)

vi.mock('../../../db/index.js', () => ({ prisma: prismaMock }))
vi.mock('../../issues/index.js', () => ({
  backfillIssueTypeReferences: vi.fn(),
  createIssueTransaction: createIssueTransactionMock,
}))

const repository = await import('../work-structure.repository.js')

const TENANT = 'prjten_1'
const PROJECT = 'prj_1'
const GOAL_ID = 'ms_parent'
const NOW = 1800000000n

const liveGoal = {
  id: GOAL_ID,
  tenantId: TENANT,
  projectId: PROJECT,
  parentGoalId: null,
  key: 'launch',
  name: 'Launch',
  deletedAt: null,
}

beforeEach(() => {
  vi.clearAllMocks()
  prismaMock.$queryRaw.mockResolvedValue([
    { id: GOAL_ID, projectId: PROJECT },
  ])
  prismaMock.goal.findFirst.mockResolvedValue(liveGoal)
  prismaMock.goal.updateMany.mockResolvedValue({ count: 0 })
  prismaMock.goal.update.mockResolvedValue({ ...liveGoal, deletedAt: NOW })
  prismaMock.issue.findMany.mockResolvedValue([])
  prismaMock.taskList.updateMany.mockResolvedValue({ count: 0 })
  issueTxMock.retrieveIssueForUpdate.mockImplementation(
    async (_tenantId: string, id: string) => ({
      id,
      tenantId: TENANT,
      goalId: GOAL_ID,
      deletedAt: null,
    })
  )
  issueTxMock.updateIssue.mockResolvedValue({})
  issueTxMock.createEvent.mockResolvedValue({})
})

describe('deleteGoal repository transaction', () => {
  it('deletes an empty Goal, locks it FOR UPDATE, detaches child Goals to top-level, and detaches task lists', async () => {
    const result = await repository.deleteGoal(TENANT, PROJECT, GOAL_ID, NOW)

    expect(result).toEqual({ status: 'deleted', clearedIssueCount: 0 })
    expect(prismaMock.$executeRaw).toHaveBeenCalledTimes(1)
    expect(prismaMock.$queryRaw).toHaveBeenCalledTimes(1)
    const lockSql = (
      prismaMock.$queryRaw.mock.calls[0]?.[0] as readonly string[]
    ).join('')
    expect(lockSql).toContain('projects_goals')
    expect(lockSql).toContain('deleted_at IS NULL')
    expect(lockSql).toContain('FOR UPDATE')
    expect(prismaMock.goal.updateMany).toHaveBeenCalledWith({
      where: {
        tenantId: TENANT,
        projectId: PROJECT,
        parentGoalId: GOAL_ID,
        deletedAt: null,
      },
      data: { parentGoalId: null, updatedAt: NOW },
    })
    expect(prismaMock.taskList.updateMany).toHaveBeenCalledWith({
      where: {
        tenantId: TENANT,
        projectId: PROJECT,
        goalId: GOAL_ID,
        deletedAt: null,
      },
      data: { goalId: null, updatedAt: NOW },
    })
    expect(prismaMock.goal.update).toHaveBeenCalledWith({
      where: { id: GOAL_ID, tenantId: TENANT, projectId: PROJECT },
      data: { deletedAt: NOW, updatedAt: NOW },
    })
  })

  it('refuses with live issue count and does not delete when live issues remain and clearIssues is false', async () => {
    prismaMock.issue.findMany.mockResolvedValue([
      { id: 'iss_1' },
      { id: 'iss_2' },
    ])

    const result = await repository.deleteGoal(TENANT, PROJECT, GOAL_ID, NOW)

    expect(result).toEqual({ status: 'has-issues', issueCount: 2 })
    expect(prismaMock.goal.updateMany).not.toHaveBeenCalled()
    expect(prismaMock.taskList.updateMany).not.toHaveBeenCalled()
    expect(prismaMock.goal.update).not.toHaveBeenCalled()
    expect(issueTxMock.updateIssue).not.toHaveBeenCalled()
  })

  it('clears live issues, records goal-changed events, detaches children, and soft-deletes in the same transaction when clearIssues is true', async () => {
    prismaMock.issue.findMany.mockResolvedValue([
      { id: 'iss_1' },
      { id: 'iss_2' },
    ])

    const result = await repository.deleteGoal(TENANT, PROJECT, GOAL_ID, NOW, {
      clearIssues: true,
      actorUserId: 'usr_actor',
    })

    expect(result).toEqual({ status: 'deleted', clearedIssueCount: 2 })
    expect(createIssueTransactionMock).toHaveBeenCalledTimes(1)
    expect(issueTxMock.retrieveIssueForUpdate).toHaveBeenNthCalledWith(
      1,
      TENANT,
      'iss_1'
    )
    expect(issueTxMock.retrieveIssueForUpdate).toHaveBeenNthCalledWith(
      2,
      TENANT,
      'iss_2'
    )
    expect(issueTxMock.updateIssue).toHaveBeenNthCalledWith(1, 'iss_1', {
      goalId: null,
      updatedAt: NOW,
    })
    expect(issueTxMock.updateIssue).toHaveBeenNthCalledWith(2, 'iss_2', {
      goalId: null,
      updatedAt: NOW,
    })
    expect(issueTxMock.createEvent).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        tenantId: TENANT,
        issueId: 'iss_1',
        actorUserId: 'usr_actor',
        type: 'goal-changed',
        fromValue: GOAL_ID,
        toValue: null,
        createdAt: NOW,
      })
    )
    expect(issueTxMock.createEvent).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        tenantId: TENANT,
        issueId: 'iss_2',
        actorUserId: 'usr_actor',
        type: 'goal-changed',
        fromValue: GOAL_ID,
        toValue: null,
        createdAt: NOW,
      })
    )
    expect(prismaMock.goal.update).toHaveBeenCalledWith({
      where: { id: GOAL_ID, tenantId: TENANT, projectId: PROJECT },
      data: { deletedAt: NOW, updatedAt: NOW },
    })
  })

  it('returns not-found when the Goal is already deleted or belongs to another tenant or project', async () => {
    prismaMock.$queryRaw.mockResolvedValueOnce([])
    expect(
      await repository.deleteGoal(TENANT, PROJECT, GOAL_ID, NOW)
    ).toEqual({ status: 'not-found' })
    expect(prismaMock.issue.findMany).not.toHaveBeenCalled()
    expect(prismaMock.goal.update).not.toHaveBeenCalled()

    prismaMock.$queryRaw.mockResolvedValueOnce([
      { id: GOAL_ID, projectId: 'prj_other' },
    ])
    expect(
      await repository.deleteGoal(TENANT, PROJECT, GOAL_ID, NOW)
    ).toEqual({ status: 'not-found' })
    expect(prismaMock.issue.findMany).not.toHaveBeenCalled()
    expect(prismaMock.goal.update).not.toHaveBeenCalled()
  })

  it('fails closed if required transaction operations are missing instead of deleting', async () => {
    prismaMock.$transaction.mockImplementationOnce(async (cb) =>
      cb({
        $executeRaw: prismaMock.$executeRaw,
        $queryRaw: prismaMock.$queryRaw,
        goal: prismaMock.goal,
        taskList: prismaMock.taskList,
      })
    )

    await expect(
      repository.deleteGoal(TENANT, PROJECT, GOAL_ID, NOW)
    ).rejects.toThrow()
    expect(prismaMock.goal.update).not.toHaveBeenCalled()
  })
})
