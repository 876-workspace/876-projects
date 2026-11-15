import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  delivery: vi.fn(),
  actor: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.requireAccess,
}))
vi.mock('@/lib/teams/actor', () => ({
  resolveTeamActorMembershipId: mocks.actor,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { reports: { delivery: mocks.delivery } },
}))

const { GET } = await import('./route.js')

const PERIOD_QUERY = '?from=1788220800&to=1790812800'

const DELIVERY_REPORT = {
  object: 'projects.delivery-report',
  period: { from: 1788220800, to: 1790812800 },
  deploymentFrequency: { value: 1.5, sampleSize: 3, reason: null },
  leadTimeSeconds: { value: 7200, sampleSize: 3, reason: null },
  changeFailureRate: { value: 0.25, sampleSize: 4, reason: null },
  timeToRestoreSeconds: {
    value: null,
    sampleSize: 1,
    reason: 'Not enough deployments yet',
  },
  weeklySeries: [{ weekStart: 1788220800, deployments: 3, failures: 1 }],
}

function request(search: string) {
  return new Request(`http://localhost/api/reports/delivery${search}`)
}

describe('GET /api/reports/delivery', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.requireAccess.mockResolvedValue({
      response: null,
      orgId: 'org_1',
      userId: 'usr_1',
    })
    mocks.actor.mockResolvedValue('mem_1')
    mocks.delivery.mockResolvedValue({ data: DELIVERY_REPORT, error: null })
  })

  it('requires reports view permission and returns delivery report JSON', async () => {
    const response = await GET(request(PERIOD_QUERY))

    expect(mocks.requireAccess).toHaveBeenCalledWith({
      module: 'reports',
      permission: 'projects.view',
    })
    expect(mocks.delivery).toHaveBeenCalledWith('org_1', {
      from: 1788220800,
      to: 1790812800,
      projectId: undefined,
      unit: undefined,
      actorMembershipId: 'mem_1',
    })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      data: DELIVERY_REPORT,
      error: null,
    })
  })

  it('forwards projectId and unit filters', async () => {
    await GET(request(`${PERIOD_QUERY}&projectId=prj_1&unit=@876/web`))

    expect(mocks.delivery).toHaveBeenCalledWith('org_1', {
      from: 1788220800,
      to: 1790812800,
      projectId: 'prj_1',
      unit: '@876/web',
      actorMembershipId: 'mem_1',
    })
  })

  it('streams CSV export when format=csv', async () => {
    mocks.delivery.mockResolvedValue({
      data: 'metric,value,sampleSize,reason\ndeploymentFrequency,1.5,3,',
      error: null,
    })

    const response = await GET(request(`${PERIOD_QUERY}&format=csv`))

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('text/csv')
    expect(await response.text()).toContain('deploymentFrequency,1.5,3,')
  })

  it('rejects invalid periods with 422', async () => {
    const response = await GET(request('?from=1790812800&to=1788220800'))

    expect(response.status).toBe(422)
    expect(mocks.delivery).not.toHaveBeenCalled()
  })
})
