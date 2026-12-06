import { beforeEach, expect, it, vi } from 'vitest'

import { reportResult } from '@/test/report-results'

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  csv: vi.fn(),
  run: vi.fn(),
}))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.access }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { reports: { export: mocks.csv, run: mocks.run } },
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
  mocks.run.mockResolvedValue({
    data: reportResult([], {
      totals: [{ currency: null, cells: { records: 3, 'final-reports': 2 } }],
    }),
    error: null,
  })
})
const period = {
  scope: { type: 'project', id: 'prj_1' },
  period: { key: 'custom', from: 100, to: 200 },
}
it.each([
  ['orchestration', 'orchestration'],
  ['retries', 'execution-retries'],
  ['usage/developer', 'developer-usage'],
  ['usage/family-root', 'family-root-usage'],
  ['usage/family', 'family-usage'],
  ['usage/model', 'model-usage'],
  ['usage/effort', 'effort-usage'],
  ['usage/model-effort', 'model-effort-usage'],
  ['usage/provider', 'provider-usage'],
  ['usage/harness', 'harness-usage'],
  ['usage/route', 'route-usage'],
])(
  'exports %s under Delivery authority and session organization',
  async (name, key) => {
    const response = await get(name)
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'delivery',
      permission: 'delivery.view',
    })
    expect(mocks.csv).toHaveBeenCalledWith(
      'session_org',
      { key, ...period },
      { signal: expect.any(AbortSignal) }
    )
    expect(response.headers.get('content-type')).toBe('text/csv; charset=utf-8')
    expect(response.headers.get('content-disposition')).toBe(
      `attachment; filename="ai-delivery-${name.replace('/', '-')}.csv"`
    )
    expect(await response.text()).toBe('label,count\nModel,2\n')
  }
)
it('exports the overview figures one per line', async () => {
  expect(await (await get('overview')).text()).toBe(
    'metric,count\r\nfinalReports,2\r\n'
  )
})
it('exports session outcomes followed by report results', async () => {
  const response = await get('results')
  expect(mocks.csv).toHaveBeenCalledTimes(2)
  expect(await response.text()).toBe(
    'label,count\nModel,2\n\r\nlabel,count\nModel,2\n'
  )
})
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
  expect((await get('retries', query)).status).toBe(422)
  expect(mocks.csv).not.toHaveBeenCalled()
})
it('preserves project-not-found failures', async () => {
  mocks.csv.mockResolvedValue({
    data: null,
    error: { code: 'projects/project-not-found', message: 'Missing project' },
  })
  expect((await get()).status).toBe(404)
})
