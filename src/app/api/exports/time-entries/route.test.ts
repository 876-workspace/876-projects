import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  checkExport: vi.fn(),
  getSession: vi.fn(),
  list: vi.fn(),
  createClient: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.requireAccess,
}))
vi.mock('@/lib/clients/projects', () => ({ projects: { tenants: { checkExportPolicy: mocks.checkExport } } }))
vi.mock('@/lib/auth/session', () => ({
  getAuthSession: mocks.getSession,
}))
vi.mock('@/lib/clients/time', () => ({
  createTimeSessionClient: mocks.createClient,
  unixSecondsToDateOnly: (value: number) =>
    new Date(value * 1000).toISOString().slice(0, 10),
}))

const { GET } = await import('./route.js')

const ENTRY = {
  id: 'tte_1',
  workerId: 'usr_1',
  workDate: '2026-09-01',
  startedAt: 1788400000,
  endedAt: 1788403600,
  durationMinutes: 60,
  source: 'manual',
  contextResource: 'project',
  contextId: 'prj_1',
  parentContextId: 'prj_1',
  approvalStatus: 'draft',
  note: null,
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.checkExport.mockResolvedValue({ data: { allowed: true }, error: null })
  mocks.requireAccess.mockResolvedValue({
    response: null,
    orgId: 'org_1',
    userId: 'user_1',
  })
  mocks.getSession.mockResolvedValue({
    user: { id: 'user_1' },
    accessToken: 'tok_1',
  })
  mocks.list.mockResolvedValue({
    data: { data: [ENTRY], has_more: false },
    error: null,
  })
  mocks.createClient.mockReturnValue({ entries: { list: mocks.list } })
})

describe('GET /api/exports/time-entries', () => {
  it('rejects a workspace export before reading shared Time records', async () => {
    mocks.checkExport.mockResolvedValueOnce({ data: null, error: { code: 'projects/export-policy-blocked', message: 'Restricted' } })
    const response = await GET(new NextRequest('http://localhost/x'))
    expect(response.status).toBe(403)
    expect(mocks.list).not.toHaveBeenCalled()
  })

  it('requires the projects view permission', async () => {
    await GET(new NextRequest('http://localhost/x'))
    expect(mocks.requireAccess).toHaveBeenCalledWith({
      module: 'time-tracking',
      permission: 'projects.view',
    })
  })

  it('exports Time entries scoped to the projects context', async () => {
    const response = await GET(
      new NextRequest('http://localhost/x?projectId=prj_1')
    )

    expect(mocks.createClient).toHaveBeenCalledWith('tok_1')
    expect(mocks.list).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({
        contextService: 'projects',
        parentContextId: 'prj_1',
      })
    )
    expect(response.headers.get('content-type')).toContain('text/csv')
    expect(response.headers.get('content-disposition')).toContain(
      'time-entries.csv'
    )
    const text = await response.text()
    expect(text.split('\n')[0]).toContain('workerId,workDate')
    expect(text).toContain('tte_1')
  })

  it('maps a worker filter and date bounds to the Time filter', async () => {
    await GET(
      new NextRequest(
        'http://localhost/x?userId=usr_1&from=1788400000&to=1788486400'
      )
    )

    expect(mocks.list).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({
        workerId: 'usr_1',
        from: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        to: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      })
    )
  })

  it('rejects a negative from bound with 422', async () => {
    const response = await GET(new NextRequest('http://localhost/x?from=-1'))
    expect(response.status).toBe(422)
    expect(mocks.list).not.toHaveBeenCalled()
  })

  it('maps a Time service failure to its status', async () => {
    mocks.list.mockResolvedValue({
      data: null,
      error: { code: 'time/invalid-request', message: 'Down.' },
    })
    const response = await GET(new NextRequest('http://localhost/x'))
    expect(response.status).toBe(422)
  })
})
