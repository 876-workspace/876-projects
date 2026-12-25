import { describe, expect, it, vi } from 'vitest'
import type { NextRequest } from 'next/server'

import { DELETE } from './route.js'

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  remove: vi.fn(),
  update: vi.fn(),
}))
vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.requireAccess,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { labels: { delete: mocks.remove, update: mocks.update } },
}))

const route = { params: Promise.resolve({ labelId: 'lbl_1' }) }
const request = (method: 'DELETE' | 'PATCH', body?: object): NextRequest => {
  const url = new URL('https://example.test/api/labels/lbl_1')
  return Object.assign(
    new Request(url, {
      method,
      ...(body ? { body: JSON.stringify(body) } : {}),
    }),
    { nextUrl: url }
  ) as unknown as NextRequest
}

describe('label detail mutation routes', () => {
  it('requires labels.delete and makes no SDK call when denied', async () => {
    mocks.requireAccess.mockResolvedValue({
      response: new Response(null, { status: 403 }),
    })
    const response = await DELETE(request('DELETE'), route)
    expect(response.status).toBe(403)
    expect(mocks.requireAccess).toHaveBeenCalledExactlyOnceWith({
      module: 'issues',
      permission: 'labels.delete',
    })
    expect(mocks.remove).not.toHaveBeenCalled()
  })

  it('preserves an organization-safe not-found response', async () => {
    mocks.requireAccess.mockResolvedValue({ orgId: 'org_1' })
    mocks.remove.mockResolvedValue({
      data: null,
      error: { code: 'projects/label-not-found', message: 'Label not found.' },
    })
    const response = await DELETE(request('DELETE'), route)
    expect(response.status).toBe(404)
    expect(await response.json()).toMatchObject({
      error: { code: 'projects/label-not-found' },
    })
  })
})
