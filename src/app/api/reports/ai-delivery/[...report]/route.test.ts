import { beforeEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ access: vi.fn(), csv: vi.fn() }))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.access }))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    reports: {
      aiDelivery: {
        overview: mocks.csv,
        results: mocks.csv,
        orchestration: mocks.csv,
        retries: mocks.csv,
        usage: {
          model: mocks.csv,
          provider: mocks.csv,
          harness: mocks.csv,
          route: mocks.csv,
        },
      },
    },
  },
}))
const { GET } = await import('./route.js')
function get(name = 'usage/model', query = 'from=100&to=200&projectId=prj_1') {
  return GET(
    new Request(`http://localhost/api/reports/ai-delivery/${name}?${query}`),
    { params: Promise.resolve({ report: name.split('/') }) }
  )
}
beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({ response: null, orgId: 'session_org' })
  mocks.csv.mockResolvedValue({ data: 'label,count\nModel,2\n', error: null })
})
it.each([
  'overview',
  'results',
  'orchestration',
  'retries',
  'usage/model',
  'usage/provider',
  'usage/harness',
  'usage/route',
])(
  'exports %s under Delivery authority and session organization',
  async (name) => {
    const response = await get(name)
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'delivery',
      permission: 'delivery.view',
    })
    expect(mocks.csv).toHaveBeenCalledWith('session_org', {
      from: 100,
      to: 200,
      projectId: 'prj_1',
      format: 'csv',
      signal: expect.any(AbortSignal),
    })
    expect(response.headers.get('content-type')).toBe('text/csv; charset=utf-8')
    expect(response.headers.get('content-disposition')).toBe(
      `attachment; filename="ai-delivery-${name.replace('/', '-')}.csv"`
    )
    expect(await response.text()).toBe('label,count\nModel,2\n')
  }
)
it('rejects undeclared paths before authorization', async () => {
  expect((await get('usage/arbitrary')).status).toBe(404)
  expect(mocks.access).not.toHaveBeenCalled()
  expect(mocks.csv).not.toHaveBeenCalled()
})
it('does not call the service after access is denied', async () => {
  mocks.access.mockResolvedValue({
    response: new Response(null, { status: 403 }),
  })
  expect((await get()).status).toBe(403)
  expect(mocks.csv).not.toHaveBeenCalled()
})
it.each([
  'from=200&to=100',
  'from=-1&to=200',
  'from=100&to=200&orgId=other',
  'from=100&to=200&projectId=',
  'from=100&to=200&extra=1',
])('rejects invalid export query %s', async (query) => {
  expect((await get('overview', query)).status).toBe(422)
  expect(mocks.csv).not.toHaveBeenCalled()
})
it('preserves project-not-found failures', async () => {
  mocks.csv.mockResolvedValue({
    data: null,
    error: { code: 'projects/project-not-found', message: 'Missing project' },
  })
  expect((await get()).status).toBe(404)
})
