import { beforeEach, describe, expect, it, vi } from 'vitest'

const { tenantsMock, repositoryMock } = vi.hoisted(() => ({
  tenantsMock: { resolveTenant: vi.fn() },
  repositoryMock: {
    retrieveReportProject: vi.fn(),
    retrieveReportReleaseUnit: vi.fn(),
    listReportProjects: vi.fn(),
    listDeliveryDeployments: vi.fn(),
    listDeliveryChangeEntriesWithMergeTimes: vi.fn(),
    listDeliveryRegressionBugs: vi.fn(),
  },
}))

vi.mock('../../tenants/index.js', () => tenantsMock)
vi.mock('../reports.repository.js', () => repositoryMock)

import { getDeliveryReport } from '../delivery-report.service.js'

const DAY = 86_400
const FROM = 1_700_000_000
const TO = FROM + 14 * DAY

describe('delivery-report service', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    tenantsMock.resolveTenant.mockResolvedValue({
      id: 'ten_1',
      organizationId: 'org_1',
    })
    repositoryMock.listReportProjects.mockResolvedValue([
      { id: 'prj_1', tenantId: 'ten_1', name: 'Web', key: 'WEB', archivedAt: null },
    ])
    repositoryMock.retrieveReportProject.mockResolvedValue({
      id: 'prj_1',
      tenantId: 'ten_1',
      name: 'Web',
      key: 'WEB',
      archivedAt: null,
    })
    repositoryMock.retrieveReportReleaseUnit.mockResolvedValue({
      id: 'unit_1',
      projectId: 'prj_1',
      tagPrefix: 'web',
      packageName: '@876/web',
    })
    repositoryMock.listDeliveryDeployments.mockResolvedValue([])
    repositoryMock.listDeliveryChangeEntriesWithMergeTimes.mockResolvedValue([])
    repositoryMock.listDeliveryRegressionBugs.mockResolvedValue([])
  })

  it('computes deployment frequency, lead time, change failure rate and time to restore from deployment fixtures', async () => {
    // 2 weeks = 14 days, 3 succeeded deploys, 3 failed/rolled-back deploys recovered by succeeded deploys
    repositoryMock.listDeliveryDeployments.mockResolvedValue([
      // Unit A: fail at +1d, succeed at +1d+3600s (restore 3600s, release r1)
      {
        id: 'dep_1',
        releaseId: 'rel_1',
        releaseUnitId: 'unit_1',
        projectId: 'prj_1',
        environment: 'production',
        status: 'failed',
        startedAt: BigInt(FROM + DAY),
        finishedAt: BigInt(FROM + DAY),
      },
      {
        id: 'dep_2',
        releaseId: 'rel_1',
        releaseUnitId: 'unit_1',
        projectId: 'prj_1',
        environment: 'production',
        status: 'succeeded',
        startedAt: BigInt(FROM + DAY + 3600),
        finishedAt: BigInt(FROM + DAY + 3600),
      },
      // Unit A: rolled-back at +4d, succeeded at +4d+7200s (restore 7200s, release r2)
      {
        id: 'dep_3',
        releaseId: 'rel_2',
        releaseUnitId: 'unit_1',
        projectId: 'prj_1',
        environment: 'production',
        status: 'rolled-back',
        startedAt: BigInt(FROM + 4 * DAY),
        finishedAt: BigInt(FROM + 4 * DAY),
      },
      {
        id: 'dep_4',
        releaseId: 'rel_2',
        releaseUnitId: 'unit_1',
        projectId: 'prj_1',
        environment: 'production',
        status: 'succeeded',
        startedAt: BigInt(FROM + 4 * DAY + 7200),
        finishedAt: BigInt(FROM + 4 * DAY + 7200),
      },
      // Unit A: failed at +8d, Unit B succeeds in between (must NOT restore Unit A!), Unit A succeeds at +8d+10800s (restore 10800s, rel_3)
      {
        id: 'dep_5',
        releaseId: 'rel_3',
        releaseUnitId: 'unit_1',
        projectId: 'prj_1',
        environment: 'production',
        status: 'failed',
        startedAt: BigInt(FROM + 8 * DAY),
        finishedAt: BigInt(FROM + 8 * DAY),
      },
      {
        id: 'dep_6',
        releaseId: 'rel_other',
        releaseUnitId: 'unit_other',
        projectId: 'prj_1',
        environment: 'production',
        status: 'failed',
        startedAt: BigInt(FROM + 8 * DAY + 1000),
        finishedAt: BigInt(FROM + 8 * DAY + 1000),
      },
      {
        id: 'dep_7',
        releaseId: 'rel_3',
        releaseUnitId: 'unit_1',
        projectId: 'prj_1',
        environment: 'production',
        status: 'succeeded',
        startedAt: BigInt(FROM + 8 * DAY + 10800),
        finishedAt: BigInt(FROM + 8 * DAY + 10800),
      },
    ])

    // Change entries for rel_1 (dep_2 @ +1d+3600), rel_2 (dep_4 @ +4d+7200), rel_3 (dep_7 @ +8d+10800)
    // Merge/created deltas: 3600s (via mergedAt), 7200s (fallback createdAt), 14400s (via mergedAt) => median 7200s
    repositoryMock.listDeliveryChangeEntriesWithMergeTimes.mockResolvedValue([
      {
        id: 'ce_1',
        releaseId: 'rel_1',
        createdAt: BigInt(FROM + DAY),
        mergedAt: BigInt(FROM + DAY),
      },
      {
        id: 'ce_2',
        releaseId: 'rel_2',
        createdAt: BigInt(FROM + 4 * DAY),
        mergedAt: null,
      },
      {
        id: 'ce_3',
        releaseId: 'rel_3',
        createdAt: BigInt(FROM + 7 * DAY),
        mergedAt: BigInt(FROM + 8 * DAY + 10800 - 14400),
      },
    ])

    // One regression bug on rel_other within 14d (dep_6 already failed anyway) and one bug on rel_1 opened at day 20 (outside 14d window of dep_2)
    repositoryMock.listDeliveryRegressionBugs.mockResolvedValue([
      {
        id: 'bug_late',
        introducedInReleaseId: 'rel_1',
        createdAt: BigInt(FROM + 20 * DAY),
      },
    ])

    const result = await getDeliveryReport('org_1', { from: FROM, to: TO })

    expect(result.error).toBeNull()
    expect(result.data).toEqual({
      object: 'projects.delivery-report',
      period: { from: FROM, to: TO },
      // 3 succeeded / 2 weeks = 1.5
      deploymentFrequency: { value: 1.5, sampleSize: 3, reason: null },
      // median([3600, 7200, 14400]) = 7200
      leadTimeSeconds: { value: 7200, sampleSize: 3, reason: null },
      // 4 failed/rolled-back out of 7 total terminal deployments
      changeFailureRate: { value: 0.5714, sampleSize: 7, reason: null },
      // median([3600, 7200, 10800]) = 7200 (dep_6 has no recovery)
      timeToRestoreSeconds: { value: 7200, sampleSize: 3, reason: null },
      weeklySeries: [
        { weekStart: FROM, deployments: 2, failures: 2 },
        { weekStart: FROM + 7 * DAY, deployments: 1, failures: 2 },
      ],
    })
  })

  it('attributes succeeded deployment as failed when an introducedIn bug opens within 14 days', async () => {
    repositoryMock.listDeliveryDeployments.mockResolvedValue([
      {
        id: 'dep_1',
        releaseId: 'rel_1',
        releaseUnitId: 'unit_1',
        projectId: 'prj_1',
        environment: 'production',
        status: 'succeeded',
        startedAt: BigInt(FROM + DAY),
        finishedAt: BigInt(FROM + DAY),
      },
      {
        id: 'dep_2',
        releaseId: 'rel_2',
        releaseUnitId: 'unit_1',
        projectId: 'prj_1',
        environment: 'production',
        status: 'succeeded',
        startedAt: BigInt(FROM + 2 * DAY),
        finishedAt: BigInt(FROM + 2 * DAY),
      },
      {
        id: 'dep_3',
        releaseId: 'rel_3',
        releaseUnitId: 'unit_1',
        projectId: 'prj_1',
        environment: 'production',
        status: 'succeeded',
        startedAt: BigInt(FROM + 3 * DAY),
        finishedAt: BigInt(FROM + 3 * DAY),
      },
    ])
    repositoryMock.listDeliveryRegressionBugs.mockResolvedValue([
      {
        id: 'bug_1',
        introducedInReleaseId: 'rel_2',
        createdAt: BigInt(FROM + 5 * DAY),
      },
    ])

    const result = await getDeliveryReport('org_1', { from: FROM, to: TO })

    expect(result.error).toBeNull()
    expect(result.data?.changeFailureRate).toEqual({
      value: 0.3333,
      sampleSize: 3,
      reason: null,
    })
  })

  it('returns null values with "Not enough deployments yet" below three samples', async () => {
    repositoryMock.listDeliveryDeployments.mockResolvedValue([
      {
        id: 'dep_1',
        releaseId: 'rel_1',
        releaseUnitId: 'unit_1',
        projectId: 'prj_1',
        environment: 'production',
        status: 'succeeded',
        startedAt: BigInt(FROM + DAY),
        finishedAt: BigInt(FROM + DAY),
      },
      {
        id: 'dep_2',
        releaseId: 'rel_2',
        releaseUnitId: 'unit_1',
        projectId: 'prj_1',
        environment: 'production',
        status: 'succeeded',
        startedAt: BigInt(FROM + 2 * DAY),
        finishedAt: BigInt(FROM + 2 * DAY),
      },
    ])

    const result = await getDeliveryReport('org_1', { from: FROM, to: TO })

    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      deploymentFrequency: {
        value: null,
        sampleSize: 2,
        reason: 'Not enough deployments yet',
      },
      leadTimeSeconds: {
        value: null,
        sampleSize: 0,
        reason: 'Not enough deployments yet',
      },
      changeFailureRate: {
        value: null,
        sampleSize: 2,
        reason: 'Not enough deployments yet',
      },
      timeToRestoreSeconds: {
        value: null,
        sampleSize: 0,
        reason: 'Not enough deployments yet',
      },
    })
  })

  it('resolves projectId and unit filters and passes them to repository', async () => {
    const result = await getDeliveryReport('org_1', {
      from: FROM,
      to: TO,
      projectId: 'WEB',
      unit: '@876/web',
    })

    expect(result.error).toBeNull()
    expect(repositoryMock.retrieveReportProject).toHaveBeenCalledWith(
      'ten_1',
      'WEB',
      undefined
    )
    expect(repositoryMock.retrieveReportReleaseUnit).toHaveBeenCalledWith(
      'ten_1',
      '@876/web',
      'prj_1'
    )
    expect(repositoryMock.listDeliveryDeployments).toHaveBeenCalledWith('ten_1', {
      projectId: 'prj_1',
      releaseUnitId: 'unit_1',
      readableProjectIds: undefined,
    })
  })

  it('returns not found error when unit filter does not exist', async () => {
    repositoryMock.retrieveReportReleaseUnit.mockResolvedValue(null)

    const result = await getDeliveryReport('org_1', {
      from: FROM,
      to: TO,
      unit: 'missing-unit',
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/release-unit-not-found')
  })
})
