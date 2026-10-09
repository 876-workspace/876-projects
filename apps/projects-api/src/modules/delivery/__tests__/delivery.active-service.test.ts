import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getError } from '../../../http/errors.js'
const mocks = vi.hoisted(() => ({
  resolveEnabledTenant: vi.fn(),
  listActiveWork: vi.fn(),
}))
vi.mock('../delivery.service.js', () => ({
  resolveEnabledTenant: mocks.resolveEnabledTenant,
}))
vi.mock('../delivery.active-repository.js', () => ({
  listActiveWork: mocks.listActiveWork,
}))
const service = await import('../delivery.active-service.js')
beforeEach(() => {
  vi.resetAllMocks()
  mocks.resolveEnabledTenant.mockResolvedValue({
    data: { id: 'tenant_1' },
    error: null,
  })
  mocks.listActiveWork.mockResolvedValue([])
})
describe('active work service boundary', () => {
  it('uses resolved tenant and normalized filters with default bound', async () => {
    expect(
      await service.listActiveWork('org_1', { projectId: 'prj_1' })
    ).toEqual({
      data: { items: [], hasMore: false, totalCount: null },
      error: null,
    })
    expect(mocks.listActiveWork).toHaveBeenCalledWith('tenant_1', {
      projectId: 'prj_1',
      liveOnly: false,
      limit: 25,
      startingAfter: undefined,
      milestoneId: undefined,
      cycleId: undefined,
    })
  })
  it('stops on disabled module before querying', async () => {
    mocks.resolveEnabledTenant.mockResolvedValue({
      data: null,
      error: getError('projects/delivery-disabled'),
    })
    expect((await service.listActiveWork('org_1', {})).error?.code).toBe(
      'projects/delivery-disabled'
    )
    expect(mocks.listActiveWork).not.toHaveBeenCalled()
  })
  it('rejects malformed persisted projection rather than hiding data corruption', async () => {
    mocks.listActiveWork.mockResolvedValue([
      { item: { object: 'projects.active-delivery-work' } },
    ])
    await expect(service.listActiveWork('org_1', {})).rejects.toThrow()
  })
  it('does not convert a database failure into empty successful work', async () => {
    mocks.listActiveWork.mockRejectedValue(new Error('Database unavailable'))
    await expect(service.listActiveWork('org_1', {})).rejects.toThrow(
      'Database unavailable'
    )
  })
})
