import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  bulkUpdate: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.requireAccess }))
vi.mock('@/lib/clients/projects', () => ({ projects: { issues: { bulkUpdate: mocks.bulkUpdate } } }))

const { PATCH } = await import('./route.js')

function request(body: unknown) {
  return new NextRequest('http://localhost/api/issues/bulk', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireAccess.mockResolvedValue({ response: null, orgId: 'org_1', userId: 'usr_1' })
  mocks.bulkUpdate.mockResolvedValue({ data: { object: 'list', data: [] }, error: null })
})

describe('PATCH /api/issues/bulk', () => {
  it('requires edit access', async () => {
    mocks.requireAccess.mockResolvedValue({ response: new Response('Forbidden', { status: 403 }) })
    expect((await PATCH(request({}))).status).toBe(403)
    expect(mocks.bulkUpdate).not.toHaveBeenCalled()
  })

  it('rejects more than 250 ids before the SDK call', async () => {
    const response = await PATCH(request({
      issueIds: Array.from({ length: 251 }, (_, i) => `iss_${i}`),
      operations: [{ type: 'archive' }],
    }))
    expect(response.status).toBe(422)
    expect(mocks.bulkUpdate).not.toHaveBeenCalled()
  })

  it('preserves Projects conflict status and code', async () => {
    mocks.bulkUpdate.mockResolvedValue({
      data: null,
      error: { code: 'projects/issue-revision-conflict', message: 'Some issues changed.' },
    })
    const response = await PATCH(request({
      issueIds: ['iss_1'],
      operations: [{ type: 'set-priority', value: 'high' }],
      expectedRevisions: { iss_1: 2 },
    }))
    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ error: { code: 'projects/issue-revision-conflict' } })
  })
})
