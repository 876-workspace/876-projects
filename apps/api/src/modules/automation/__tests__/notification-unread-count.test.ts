import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ count: vi.fn(), subjects: vi.fn() }))
vi.mock('../automation.repository.js', () => ({
  countUnreadNotifications: mocks.count,
  listUnreadNotificationSubjects: mocks.subjects,
}))
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: async () => ({ id: 'tenant_1' }),
}))

const { countUnreadNotifications } = await import('../automation.controller.js')

beforeEach(() => {
  mocks.count.mockResolvedValue(7)
  mocks.subjects.mockResolvedValue([
    { subjectType: null, subjectId: null },
    { subjectType: 'project', subjectId: 'prj_open' },
    { subjectType: 'project', subjectId: 'prj_private' },
  ])
})

describe('unread notification count', () => {
  it('counts in the database when the person sees every project', async () => {
    await expect(
      countUnreadNotifications('org_1', 'usr_1', null)
    ).resolves.toBe(7)
    expect(mocks.subjects).not.toHaveBeenCalled()
  })

  it('leaves out what the list would hide from a limited person', async () => {
    await expect(
      countUnreadNotifications('org_1', 'usr_1', {
        unrestricted: false,
        readableIds: new Set(['prj_open']),
        writableIds: new Set(),
        hiddenIds: ['prj_private'],
      })
    ).resolves.toBe(2)
    expect(mocks.count).not.toHaveBeenCalled()
  })
})
