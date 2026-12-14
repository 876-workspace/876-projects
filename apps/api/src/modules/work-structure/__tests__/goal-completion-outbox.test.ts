import { beforeEach, describe, expect, it, vi } from 'vitest'

const { tenants, layouts, core, structureRepository, details, automation } =
  vi.hoisted(() => ({
    tenants: { resolveTenant: vi.fn() },
    layouts: { enforceLayoutRules: vi.fn() },
    core: { retrieveGoal: vi.fn(), updateGoal: vi.fn() },
    structureRepository: { transaction: vi.fn() },
    details: {
      listGoalCustomFieldValues: vi.fn(),
      createGoalEvent: vi.fn(),
    },
    automation: {
      appendOutboxEvent: vi.fn(),
      filterEnabledRecipients: async (_t: string, _k: string, ids: readonly string[]) => [...ids],
      isNotificationEnabled: async () => true,
    },
  }))

vi.mock('../../tenants/index.js', () => tenants)
vi.mock('../../layouts/index.js', () => layouts)
vi.mock('../work-structure.service.js', () => core)
vi.mock('../work-structure.repository.js', () => structureRepository)
vi.mock('../goal-details.repository.js', () => details)
vi.mock('../../automation/index.js', () => automation)

const service = await import('../goal-details.service.js')

const tenant = { id: 'prjten_1', organizationId: 'org_1' }
let activeTx: Record<string, unknown>

function goalData(overrides = {}) {
  return {
    id: 'ms_1',
    tenantId: tenant.id,
    projectId: 'prj_1',
    key: 'M1',
    name: 'Goal one',
    description: null,
    status: 'open',
    ownerUserId: null,
    startDate: null,
    targetDate: null,
    completedAt: null,
    position: 0,
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  tenants.resolveTenant.mockResolvedValue(tenant)
  layouts.enforceLayoutRules.mockResolvedValue({ data: null, error: null })
  details.listGoalCustomFieldValues.mockResolvedValue([])
  details.createGoalEvent.mockResolvedValue({})
  core.retrieveGoal.mockResolvedValue({
    data: goalData(),
    error: null,
  })
  core.updateGoal.mockImplementation(
    async (_org: string, _id: string, input: Record<string, unknown>) => ({
      data: goalData({
        status: (input.status as string | undefined) ?? 'open',
        ...(input as Record<string, unknown>),
      }),
      error: null,
    })
  )
  activeTx = { client: { tag: 'goal-transaction-client' } }
  structureRepository.transaction.mockImplementation(
    async (callback: (tx: unknown) => Promise<unknown>) => callback(activeTx)
  )
})

describe('goal completion outbox', () => {
  it('appends goal.completed in the same transaction as completion', async () => {
    const result = await service.updateGoal('org_1', 'ms_1', {
      status: 'completed',
    })

    expect(result.error).toBeNull()
    expect(core.updateGoal).toHaveBeenCalledWith(
      'org_1',
      'ms_1',
      expect.objectContaining({ status: 'completed' }),
      expect.objectContaining({ client: activeTx.client })
    )
    expect(automation.appendOutboxEvent).toHaveBeenCalledWith(
      activeTx.client,
      expect.objectContaining({
        tenantId: tenant.id,
        type: 'goal.completed',
        subjectType: 'goal',
        subjectId: 'ms_1',
      })
    )
  })

  it('runs the same layout checks for previews without firing outbox or activity', async () => {
    const result = await service.updateGoal('org_1', 'ms_1', {
      summary: 'Summary preview', status: 'completed', dryRun: true,
    })
    expect(result.error).toBeNull()
    expect(layouts.enforceLayoutRules).toHaveBeenCalledOnce()
    expect(core.updateGoal).toHaveBeenCalledWith(
      'org_1', 'ms_1', { summary: 'Summary preview', status: 'completed' }, { dryRun: true }
    )
    expect(structureRepository.transaction).not.toHaveBeenCalled()
    expect(automation.appendOutboxEvent).not.toHaveBeenCalled()
    expect(details.createGoalEvent).not.toHaveBeenCalled()
  })

  it('appends nothing when the goal does not complete', async () => {
    const result = await service.updateGoal('org_1', 'ms_1', {
      name: 'Renamed goal',
    })

    expect(result.error).toBeNull()
    expect(automation.appendOutboxEvent).not.toHaveBeenCalled()
  })
})
