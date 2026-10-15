import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  getSession: vi.fn(),
  retrieve: vi.fn(),
  createClient: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.requireAccess,
}))
vi.mock('@/lib/auth/session', () => ({
  getAuthSession: mocks.getSession,
}))
vi.mock('@/lib/clients/time', () => ({
  createTimeSessionClient: mocks.createClient,
  unixSecondsToDateOnly: (value: number) =>
    new Date(value * 1000).toISOString().slice(0, 10),
}))

const { GET } = await import('./route')

const PERIOD_QUERY = 'from=1788220800&to=1790812800'

const TIME_SUMMARY = {
  object: 'time-summary',
  from: '2026-09-01',
  to: '2026-10-01',
  totalMinutes: 120,
  byWorker: [{ key: 'usr_1', minutes: 120 }],
  byDay: [{ key: '2026-09-01', minutes: 120 }],
  byContext: [{ key: 'prj_1', minutes: 120 }],
  byStatus: [{ key: 'draft', minutes: 120 }],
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
  mocks.getSession.mockResolvedValue({
    user: { id: 'usr_1' },
    accessToken: 'tok_1',
  })
  mocks.retrieve.mockResolvedValue({ data: TIME_SUMMARY, error: null })
  mocks.createClient.mockReturnValue({
    summaries: { retrieve: mocks.retrieve },
  })
})

describe('GET /api/reports/time', () => {
  it('requires the projects view permission', async () => {
    await GET(request(PERIOD_QUERY))

    expect(mocks.requireAccess).toHaveBeenCalledWith({
      module: 'time-tracking',
      permission: 'projects.view',
    })
  })

  it('reads the Time summary scoped to the projects context', async () => {
    const response = await GET(request(`${PERIOD_QUERY}&groupBy=user`))

    expect(mocks.createClient).toHaveBeenCalledWith('tok_1')
    expect(mocks.retrieve).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({ contextService: 'projects' })
    )
    expect(await response.json()).toEqual({ data: TIME_SUMMARY, error: null })
  })

  it('maps unix bounds to date-only bounds for the Time filter', async () => {
    await GET(request(PERIOD_QUERY))

    expect(mocks.retrieve).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({
        from: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        to: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      })
    )
  })

  it('rejects a dimension the report cannot group by', async () => {
    const response = await GET(request(`${PERIOD_QUERY}&groupBy=team`))

    expect(response.status).toBe(422)
    expect(mocks.retrieve).not.toHaveBeenCalled()
  })

  it('streams the context groups as a csv download', async () => {
    const response = await GET(request(`${PERIOD_QUERY}&format=csv`))

    expect(response.headers.get('content-disposition')).toContain(
      'time-report.csv'
    )
    const text = await response.text()
    expect(text.split('\n')[0]).toBe('group,minutes')
    expect(text).toContain('prj_1,120')
  })

  it('reports a period the Time service refuses as a failure', async () => {
    mocks.retrieve.mockResolvedValue({
      data: null,
      error: {
        code: 'time/invalid-request',
        message: 'Enter a valid report period.',
      },
    })

    const response = await GET(request(PERIOD_QUERY))

    expect(response.status).toBe(422)
  })

  it('answers the authorization failure without touching the Time service', async () => {
    mocks.requireAccess.mockResolvedValue({
      response: new Response(null, { status: 401 }),
    })

    const response = await GET(request(PERIOD_QUERY))

    expect(response.status).toBe(401)
    expect(mocks.retrieve).not.toHaveBeenCalled()
  })
})
