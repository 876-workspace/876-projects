import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  select: vi.fn(),
  eligible: vi.fn(),
  update: vi.fn(),
  notify: vi.fn(),
  entitled: vi.fn(),
  modules: vi.fn(),
}))
vi.mock('../issue-auto-close.repository.js', () => ({
  autoCloseCandidates: mocks.select,
  stillAutoCloseEligible: mocks.eligible,
}))
vi.mock('../issues.service.js', () => ({ update: mocks.update }))
vi.mock('../issue-auto-close.notifications.js', () => ({
  notifyOfAutomaticClose: mocks.notify,
}))
vi.mock('../../../platform/module-entitlements.js', () => ({
  resolveModuleEntitlements: mocks.entitled,
}))
vi.mock('../../module-state/index.js', () => ({
  effectiveModules: mocks.modules,
}))

const { closeStaleIssues } = await import('../issue-auto-close.worker.js')

const candidate = {
  id: 'iss_1',
  teamId: 'team_1',
  tenantId: 'tenant_1',
  organizationId: 'org_1',
  identifier: 'ISS-1',
  revision: 12,
  policyRevision: 3,
  destinationKey: 'canceled',
  destinationStateId: 'wfs_cancel',
}
const now = 1_800_000_000
const updated = {
  id: candidate.id,
  identifier: candidate.identifier,
  revision: 13,
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.select.mockResolvedValue([candidate])
  mocks.eligible.mockResolvedValue(true)
  mocks.entitled.mockResolvedValue(['issues'])
  mocks.modules.mockResolvedValue({ data: ['issues'] })
  mocks.notify.mockResolvedValue(null)
  mocks.update.mockImplementation(async (_org, _issue, _input, context) =>
    (await context.confirmAutomaticClose('tx'))
      ? { data: updated, error: null }
      : {
          data: null,
          error: {
            code: 'projects/issue-auto-close-ineligible',
            httpStatus: 409,
          },
        }
  )
})

describe('stale Issue closure job', () => {
  it('uses the ordinary transition with a verified revision, recheck and audit actor', async () => {
    expect(await closeStaleIssues(now)).toEqual({
      checked: 1,
      closed: 1,
      skipped: 0,
      failed: 0,
      notificationFailures: 0,
    })
    expect(mocks.eligible).toHaveBeenCalledWith('tx', candidate, now)
    expect(mocks.update).toHaveBeenCalledWith(
      'org_1',
      'iss_1',
      { status: 'canceled', expectedRevision: 12 },
      expect.objectContaining({
        actor: { type: 'system', id: 'team-issue-auto-close' },
      })
    )
    expect(mocks.notify).toHaveBeenCalledWith(
      candidate,
      updated,
      expect.any(Map)
    )
  })
  it('does not notify or retry a now-ineligible or already closed record', async () => {
    mocks.eligible.mockResolvedValue(false)
    expect(await closeStaleIssues(now)).toMatchObject({ closed: 0, skipped: 1 })
    expect(mocks.notify).not.toHaveBeenCalled()
  })
  it('does not close a record when the Issues module has been disabled', async () => {
    mocks.modules.mockResolvedValue({ data: [] })
    expect(await closeStaleIssues(now)).toMatchObject({ closed: 0, skipped: 1 })
    expect(mocks.update).not.toHaveBeenCalled()
  })
  it('distinguishes closure from a subscriber delivery failure', async () => {
    mocks.notify.mockRejectedValue(new Error('preferences unavailable'))
    expect(await closeStaleIssues(now)).toMatchObject({
      closed: 1,
      failed: 0,
      notificationFailures: 1,
    })
  })
})
