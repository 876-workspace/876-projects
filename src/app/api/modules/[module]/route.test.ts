import { describe, expect, it, vi } from 'vitest'
import type { NextRequest } from 'next/server'
import { POST } from './route'

const mocks = vi.hoisted(() => ({
  requireApiPermission: vi.fn(),
  update: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiPermission: mocks.requireApiPermission,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { modules: { update: mocks.update } },
}))

describe('POST /api/modules/[module]', () => {
  it('redirects on the browser origin even if the server sees localhost', async () => {
    mocks.requireApiPermission.mockResolvedValue({ orgId: 'org_1', userId: 'usr_1' })
    mocks.update.mockResolvedValue({ error: null })
    const request = new Request('http://localhost:3000/api/modules/time', {
      method: 'POST',
      body: new URLSearchParams({ isEnabled: 'true' }),
    }) as NextRequest

    const response = await POST(request, { params: Promise.resolve({ module: 'time' }) })

    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('/settings/modules')
    expect(mocks.requireApiPermission).toHaveBeenCalledWith('settings.edit')
    expect(mocks.update).toHaveBeenCalledWith('org_1', 'time', { isEnabled: true }, { actorUserId: 'usr_1' })
  })
})
