import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireApiPermission: vi.fn(),
  requireApiAccess: vi.fn(),
  setPreference: vi.fn(),
  clearPreference: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiPermission: mocks.requireApiPermission,
  requireApiAccess: mocks.requireApiAccess,
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: {
    preferences: {
      set: mocks.setPreference,
      clear: mocks.clearPreference,
    },
  },
}))

import { POST } from './route.js'

function createFormDataRequest(fields: Record<string, string>) {
  const formData = new FormData()
  for (const [k, v] of Object.entries(fields)) {
    formData.set(k, v)
  }
  return new NextRequest(
    'http://localhost/api/preferences/planning.repoStorage',
    {
      method: 'POST',
      body: formData,
    }
  )
}

describe('POST /api/preferences/[key]', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.requireApiAccess.mockResolvedValue({
      response: null,
      orgId: 'org_1',
      userId: 'usr_me',
    })
    mocks.requireApiPermission.mockResolvedValue({
      response: null,
      orgId: 'org_1',
      userId: 'usr_me',
    })
    mocks.setPreference.mockResolvedValue({
      data: { key: 'planning.repoStorage' },
      error: null,
    })
    mocks.clearPreference.mockResolvedValue({
      data: { cleared: true },
      error: null,
    })
  })

  it('refuses personal write for another user id (403, with no SDK call)', async () => {
    const req = createFormDataRequest({
      scopeType: 'user',
      scopeId: 'usr_other',
      value: JSON.stringify('permanent'),
      returnTo: '/settings/personal-agents',
    })

    const response = await POST(req, {
      params: Promise.resolve({ key: 'planning.repoStorage' }),
    })

    expect(response.status).toBe(403)
    expect(mocks.setPreference).not.toHaveBeenCalled()
    expect(mocks.clearPreference).not.toHaveBeenCalled()
  })

  it('refuses organization write without settings.edit permission (403, with no SDK call)', async () => {
    mocks.requireApiPermission.mockResolvedValueOnce({
      response: new Response(JSON.stringify({ error: 'Forbidden.' }), {
        status: 403,
      }),
    })

    const req = createFormDataRequest({
      scopeType: 'organization',
      scopeId: 'org_1',
      value: JSON.stringify('permanent'),
      returnTo: '/settings/agents',
    })

    const response = await POST(req, {
      params: Promise.resolve({ key: 'planning.repoStorage' }),
    })

    expect(response.status).toBe(403)
    expect(mocks.setPreference).not.toHaveBeenCalled()
    expect(mocks.clearPreference).not.toHaveBeenCalled()
  })

  it('passes personal actor options without permissions on successful user write', async () => {
    const req = createFormDataRequest({
      scopeType: 'user',
      scopeId: 'usr_me',
      value: JSON.stringify('never'),
      expectedRevision: '0',
      returnTo: '/settings/personal-agents',
    })

    const response = await POST(req, {
      params: Promise.resolve({ key: 'planning.repoStorage' }),
    })

    expect(mocks.setPreference).toHaveBeenCalledWith(
      'org_1',
      'planning.repoStorage',
      {
        scopeType: 'user',
        scopeId: 'usr_me',
        value: 'never',
        expectedRevision: 0,
        projectId: undefined,
      },
      {
        actorUserId: 'usr_me',
        actorPermissions: undefined,
      }
    )
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe(
      'http://localhost/settings/personal-agents'
    )
  })

  it('passes settings.edit permission in actor options on successful organization write', async () => {
    const req = createFormDataRequest({
      scopeType: 'organization',
      scopeId: 'org_1',
      value: JSON.stringify('permanent'),
      expectedRevision: '2',
      returnTo: '/settings/agents',
    })

    const response = await POST(req, {
      params: Promise.resolve({ key: 'planning.repoStorage' }),
    })

    expect(mocks.setPreference).toHaveBeenCalledWith(
      'org_1',
      'planning.repoStorage',
      {
        scopeType: 'organization',
        scopeId: 'org_1',
        value: 'permanent',
        expectedRevision: 2,
        projectId: undefined,
      },
      {
        actorUserId: 'usr_me',
        actorPermissions: ['settings.edit'],
      }
    )
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe(
      'http://localhost/settings/agents'
    )
  })

  it('calls clear when action is clear', async () => {
    const req = createFormDataRequest({
      scopeType: 'project',
      scopeId: 'prj_1',
      projectId: 'prj_1',
      action: 'clear',
      expectedRevision: '5',
      returnTo: '/projects/prj_1/settings',
    })

    const response = await POST(req, {
      params: Promise.resolve({ key: 'planning.repoStorage' }),
    })

    expect(mocks.clearPreference).toHaveBeenCalledWith(
      'org_1',
      'planning.repoStorage',
      {
        scopeType: 'project',
        scopeId: 'prj_1',
        expectedRevision: 5,
      },
      {
        actorUserId: 'usr_me',
        actorPermissions: ['settings.edit'],
      }
    )
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe(
      'http://localhost/projects/prj_1/settings'
    )
  })

  it('redirects with error parameter on API error', async () => {
    mocks.setPreference.mockResolvedValueOnce({
      data: null,
      error: { message: 'Revision conflict' },
    })

    const req = createFormDataRequest({
      scopeType: 'organization',
      scopeId: 'org_1',
      value: JSON.stringify('permanent'),
      returnTo: '/settings/agents',
    })

    const response = await POST(req, {
      params: Promise.resolve({ key: 'planning.repoStorage' }),
    })

    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe(
      'http://localhost/settings/agents?error=Revision+conflict'
    )
  })
})
