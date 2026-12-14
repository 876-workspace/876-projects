import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  audiences: vi.fn(),
  preference: vi.fn(),
  existing: vi.fn(),
  tenant: vi.fn(),
  modules: vi.fn(),
  entitlements: vi.fn(),
  people: vi.fn(),
  scope: vi.fn(),
  notify: vi.fn(),
}))
vi.mock('../../../db/index.js', () => ({
  prisma: {
    preferenceValue: {
      findMany: mocks.audiences,
      findUnique: mocks.preference,
    },
    notification: { findUnique: mocks.existing },
    tenant: { findUnique: mocks.tenant },
  },
}))
vi.mock('../../../platform/module-entitlements.js', () => ({
  resolveModuleEntitlements: mocks.entitlements,
}))
vi.mock('../../../platform/team-identity.js', () => ({
  loadCoreTeamPeople: mocks.people,
  teamPrincipal: () => null,
}))
vi.mock('../../software/project-access.js', () => ({
  isOrganizationAdminRole: () => false,
}))
vi.mock('../../module-state/index.js', () => ({
  effectiveModules: mocks.modules,
}))
vi.mock('../../automation/index.js', () => ({
  createNotificationRecord: mocks.notify,
}))
vi.mock('../status-update-feed.service.js', () => ({
  hasFollowedUpdates: mocks.scope,
}))

const { deliverWeeklyUpdateDigests, lastCompleteWeek } =
  await import('../status-update-digest.worker.js')
const monday = Date.parse('2026-12-14T08:15:00Z') / 1000
const period = lastCompleteWeek(monday)
const optIn = {
  id: 'pref_1',
  organizationId: 'org_1',
  scopeId: 'user_1',
  updatedAt: BigInt(period.from - 1),
  revision: 2,
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.audiences.mockResolvedValue([optIn])
  mocks.preference.mockResolvedValue({ value: true, revision: 2 })
  mocks.existing.mockResolvedValue(null)
  mocks.tenant.mockResolvedValue({ id: 'tenant_1' })
  mocks.entitlements.mockResolvedValue(['projects'])
  mocks.modules.mockResolvedValue({ data: ['projects'] })
  mocks.people.mockResolvedValue([
    {
      userId: 'user_1',
      status: 'active',
      projectsAccess: true,
      permissions: ['projects.view'],
    },
  ])
  mocks.scope.mockResolvedValue(true)
  mocks.notify.mockResolvedValue({ id: 'note_1' })
})

describe('weekly project update digest', () => {
  it('uses a fixed prior UTC week and creates one opaque inbox item per opt-in account and window', async () => {
    expect(period.till).toBe(Date.parse('2026-12-14T00:00:00Z') / 1000)
    expect((await deliverWeeklyUpdateDigests(monday)).sent).toBe(1)
    expect(mocks.scope).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant_1',
        actor: expect.objectContaining({ userId: 'user_1' }),
      }),
      period.from,
      period.till
    )
    expect(mocks.notify).toHaveBeenCalledWith('tenant_1', {
      userId: 'user_1',
      kind: 'project_updates_digest',
      title: 'Catch up on your followed project updates',
      subjectType: 'project-updates-feed',
      dedupeKey: expect.stringMatching(/^weekly-project-updates:/),
    })
    mocks.existing.mockResolvedValueOnce({ id: 'note_1' })
    expect((await deliverWeeklyUpdateDigests(monday + 86400)).sent).toBe(0)
    expect(mocks.notify).toHaveBeenCalledTimes(1)
    expect(mocks.existing.mock.calls[0]).toEqual(mocks.existing.mock.calls[1])
  })
  it('skips quiet windows using the live authorized feed', async () => {
    mocks.scope.mockResolvedValue(false)
    expect((await deliverWeeklyUpdateDigests(monday)).quiet).toBe(1)
    expect(mocks.notify).not.toHaveBeenCalled()
  })
  it('does not deliver after opt-out or loss of Project access', async () => {
    mocks.preference.mockResolvedValueOnce({ value: false, revision: 3 })
    expect((await deliverWeeklyUpdateDigests(monday)).denied).toBe(1)
    mocks.people.mockResolvedValueOnce([])
    expect((await deliverWeeklyUpdateDigests(monday)).denied).toBe(1)
    expect(mocks.notify).not.toHaveBeenCalled()
  })
})
