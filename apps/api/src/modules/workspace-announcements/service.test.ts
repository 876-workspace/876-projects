import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  resolveTenant: vi.fn(),
  findMany: vi.fn(),
  create: vi.fn(),
  updateMany: vi.fn(),
  findFirst: vi.fn(),
}))
vi.mock('../tenants/index.js', () => ({ resolveTenant: mocks.resolveTenant }))
vi.mock('../../db/index.js', () => ({
  prisma: {
    workspaceAnnouncement: {
      findMany: mocks.findMany,
      create: mocks.create,
      updateMany: mocks.updateMany,
      findFirst: mocks.findFirst,
    },
  },
}))

import {
  createAnnouncement,
  listAnnouncements,
  withdrawAnnouncement,
} from './service'

const NOW = 1787767200
const sample = {
  id: 'wsann_1',
  title: null,
  message: 'Scheduled maintenance',
  tone: 'warning',
  tenantId: 'tenant_1',
  dismissible: true,
  startsAt: BigInt(NOW),
  endsAt: null,
  withdrawnAt: null,
  createdAt: BigInt(NOW),
  createdBy: 'usr_1',
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.spyOn(Date, 'now').mockReturnValue(NOW * 1000)
  mocks.resolveTenant.mockImplementation(async (org: string) =>
    org === 'org_1' ? { id: 'tenant_1' } : null
  )
  mocks.findMany.mockResolvedValue([sample])
  mocks.create.mockResolvedValue(sample)
  mocks.findFirst.mockResolvedValue({ ...sample, withdrawnAt: BigInt(NOW) })
})

describe('Workspace announcements', () => {
  it('selects only active time windows for the resolved tenant and omits administrator identifiers', async () => {
    const result = await listAnnouncements('org_1', true)
    expect(mocks.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId: 'tenant_1',
          startsAt: { lte: BigInt(NOW) },
          OR: [{ endsAt: null }, { endsAt: { gt: BigInt(NOW) } }],
          withdrawnAt: null,
        },
      })
    )
    expect(result.data?.[0]).toMatchObject({ id: sample.id, startsAt: NOW })
    expect(result.data?.[0]).not.toHaveProperty('createdBy')
    await listAnnouncements('org_1', false)
    expect(mocks.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { tenantId: 'tenant_1' },
      })
    )
  })

  it('rejects invalid schedules and initializes a future message in the owning tenant', async () => {
    const invalid = await createAnnouncement(
      'org_1',
      {
        message: 'Notice',
        startsAt: NOW + 100,
        endsAt: NOW + 50,
      },
      'usr_1'
    )
    expect(invalid.error?.code).toBe('projects/invalid-request')
    expect(mocks.create).not.toHaveBeenCalled()
    await createAnnouncement(
      'org_1',
      {
        message: 'Notice',
        startsAt: NOW + 100,
        endsAt: NOW + 200,
        dismissible: false,
      },
      'usr_1'
    )
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tenantId: 'tenant_1',
          startsAt: BigInt(NOW + 100),
          endsAt: BigInt(NOW + 200),
          dismissible: false,
          createdBy: 'usr_1',
        }),
      })
    )
  })

  it('withdraws softly and does not update or reveal another workspace’s row', async () => {
    const result = await withdrawAnnouncement('org_1', 'wsann_1')
    expect(result.data?.withdrawnAt).toBe(NOW)
    expect(mocks.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: 'tenant_1', id: 'wsann_1', withdrawnAt: null },
      })
    )
    mocks.findFirst.mockResolvedValueOnce(null)
    expect((await withdrawAnnouncement('org_1', 'other')).error?.code).toBe(
      'projects/workspace-announcement-not-found'
    )
    expect(mocks.findFirst).toHaveBeenLastCalledWith({
      where: { tenantId: 'tenant_1', id: 'other' },
    })
    expect((await listAnnouncements('missing', true)).error?.code).toBe(
      'projects/tenant-not-found'
    )
    expect(mocks.findMany).not.toHaveBeenCalled()
  })
})
