import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  actor: vi.fn(),
  time: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.requireAccess,
}))
vi.mock('@/lib/teams/actor', () => ({
  resolveTeamActorMembershipId: mocks.actor,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { reports: { time: mocks.time } },
}))

const { GET } = await import('./route.js')

const PERIOD_QUERY = 'from=1788220800&to=1790812800'
const REPORT = {
  object: 'projects.time-report',
  groupBy: 'user',
  period: { from: 1788220800, to: 1790812800 },
  data: [
    {
      key: 'usr_1',
      label: 'Ada',
      billableMinutes: 90,
      nonBillableMinutes: 30,
    },
  ],
}

function request(search: string) {
  return new Request(`http://localhost/api/reports/time?${search}`)
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireAccess.mockResolvedValue({
    response: null,
    orgId: 'org_1',
    userId: 'usr_1',
  })
  mocks.actor.mockResolvedValue('mem_1')
  mocks.time.mockResolvedValue({ data: REPORT, error: null })
})

describe('GET /api/reports/time', () => {
  it('requires Reports access and returns the Team-scoped report', async () => {
    const response = await GET(request(`${PERIOD_QUERY}&groupBy=user`))

    expect(mocks.requireAccess).toHaveBeenCalledWith({
      module: 'reports',
      permission: 'projects.view',
    })
    expect(mocks.time).toHaveBeenCalledWith('org_1', {
      groupBy: 'user',
      from: 1788220800,
      to: 1790812800,
      projectId: undefined,
      actorMembershipId: 'mem_1',
    })
    expect(await response.json()).toEqual({ data: REPORT, error: null })
  })

  it('passes the acting Membership through to CSV exports', async () => {
    mocks.time.mockResolvedValue({ data: 'key,label,billable\n', error: null })

    const response = await GET(request(`${PERIOD_QUERY}&format=csv`))

    expect(mocks.time).toHaveBeenCalledWith('org_1', {
      groupBy: 'project',
      from: 1788220800,
      to: 1790812800,
      projectId: undefined,
      actorMembershipId: 'mem_1',
      format: 'csv',
    })
    expect(response.headers.get('content-disposition')).toContain(
      'time-report.csv'
    )
  })

  it('rejects invalid groupings before calling the report service', async () => {
    const response = await GET(request(`${PERIOD_QUERY}&groupBy=team`))

    expect(response.status).toBe(422)
    expect(mocks.time).not.toHaveBeenCalled()
  })

  it('fails closed when the acting Membership cannot be resolved', async () => {
    mocks.actor.mockResolvedValue(null)

    const response = await GET(request(PERIOD_QUERY))

    expect(response.status).toBe(503)
    expect(mocks.time).not.toHaveBeenCalled()
  })
})
