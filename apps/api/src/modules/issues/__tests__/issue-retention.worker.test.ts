import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  select: vi.fn(),
  eligible: vi.fn(),
  retrieve: vi.fn(),
  write: vi.fn(),
  effective: vi.fn(),
  entitled: vi.fn(),
}))
vi.mock('../issue-retention.repository.js', () => ({
  selectEligible: mocks.select,
  isStillEligible: mocks.eligible,
}))
vi.mock('../issues.repository.js', () => ({
  transaction: (fn: (tx: unknown) => Promise<unknown>) =>
    fn({
      retrieveIssueForUpdate: mocks.retrieve,
      transactionClient: 'tx',
    }),
}))
vi.mock('../issues.service.js', () => ({ applyIssueArchive: mocks.write }))
vi.mock('../../../platform/module-entitlements.js', () => ({
  resolveModuleEntitlements: mocks.entitled,
}))
vi.mock('../../module-state/index.js', () => ({
  effectiveModules: mocks.effective,
}))
const { archiveRetainedIssues } = await import('../issue-retention.worker.js')

const candidate = { id: 'iss_1', tenantId: 'tenant_1', organizationId: 'org_1' }
const issue = {
  id: candidate.id,
  tenantId: candidate.tenantId,
  teamId: 'team_1',
  archivedAt: null,
  deletedAt: null,
}
const now = 1_800_000_000

beforeEach(() => {
  vi.clearAllMocks()
  mocks.select.mockResolvedValue([candidate])
  mocks.entitled.mockResolvedValue(['issues'])
  mocks.effective.mockResolvedValue({ data: ['issues'] })
  mocks.retrieve.mockResolvedValue(issue)
  mocks.eligible.mockResolvedValue(true)
  mocks.write.mockResolvedValue(true)
})

describe('opt-in closed Issue retention', () => {
  it('rechecks while locked and invokes the ordinary archive writer with system audit attribution', async () => {
    expect(await archiveRetainedIssues(now)).toEqual({
      checked: 1,
      archived: 1,
      skipped: 0,
      failed: 0,
    })
    expect(mocks.retrieve).toHaveBeenCalledWith(
      candidate.tenantId,
      candidate.id
    )
    expect(mocks.eligible).toHaveBeenCalledWith('tx', candidate, 'team_1', now)
    expect(mocks.write).toHaveBeenCalledWith(
      expect.objectContaining({ transactionClient: 'tx' }),
      issue,
      true,
      { type: 'system', id: 'team-issue-retention' },
      now,
      'team-retention'
    )
  })
  it('leaves recently edited, reopened or newly protected Issues untouched when eligibility changes', async () => {
    mocks.eligible.mockResolvedValue(false)
    expect((await archiveRetainedIssues(now)).skipped).toBe(1)
    expect(mocks.write).not.toHaveBeenCalled()
  })
  it('a duplicate run does not create a second archive audit event', async () => {
    await archiveRetainedIssues(now)
    mocks.retrieve.mockResolvedValue({ ...issue, archivedAt: now })
    expect((await archiveRetainedIssues(now)).skipped).toBe(1)
    expect(mocks.write).toHaveBeenCalledTimes(1)
  })
  it('does not act on an organization which lost the Issues entitlement', async () => {
    mocks.effective.mockResolvedValue({ data: [] })
    expect((await archiveRetainedIssues(now)).skipped).toBe(1)
    expect(mocks.retrieve).not.toHaveBeenCalled()
  })
})
