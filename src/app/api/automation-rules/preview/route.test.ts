import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  preview: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.requireAccess,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    automationRules: {
      preview: mocks.preview,
    },
  },
}))

const { POST } = await import('./route.js')

function request(body?: unknown) {
  return new NextRequest('http://localhost/api/automation-rules/preview', {
    method: 'POST',
    headers:
      body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

const previewResult = {
  object: 'projects.automation-preview',
  trigger: 'development.pull-request.opened',
  active: {
    selectedRuleId: 'arl_1',
    noAction: false,
    reason: 'Rule matched',
    candidates: [],
  },
  shadow: {
    selectedRuleId: null,
    noAction: false,
    reason: 'No shadow rule',
    candidates: [],
  },
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireAccess.mockResolvedValue({
    response: null,
    orgId: 'org_1',
    userId: 'user_1',
  })
  mocks.preview.mockResolvedValue({ data: previewResult, error: null })
})

describe('POST /api/automation-rules/preview', () => {
  it('requires the projects view permission', async () => {
    await POST(request({ trigger: 'development.pull-request.opened' }))

    expect(mocks.requireAccess).toHaveBeenCalledWith({
      module: 'automation',
      permission: 'projects.view',
    })
  })

  it('rejects unauthenticated requests', async () => {
    mocks.requireAccess.mockResolvedValueOnce({
      response: new Response(JSON.stringify({ error: 'unauthorized' }), {
        status: 401,
      }),
      orgId: '',
      userId: '',
    })

    const res = await POST(
      request({ trigger: 'development.pull-request.opened' })
    )
    expect(res.status).toBe(401)
    expect(mocks.preview).not.toHaveBeenCalled()
  })

  it('forwards the request with tenant isolation', async () => {
    const payload = {
      trigger: 'development.pull-request.opened',
      targetBranch: 'main',
    }

    const res = await POST(request(payload))
    expect(res.status).toBe(200)
    expect(mocks.preview).toHaveBeenCalledWith('org_1', payload)
    const json = await res.json()
    expect(json.data.object).toBe('projects.automation-preview')
    expect(json.data.active.selectedRuleId).toBe('arl_1')
  })

  it('validates required trigger', async () => {
    const res = await POST(request({ targetBranch: 'main' }))
    expect(res.status).toBe(400)
    expect(mocks.preview).not.toHaveBeenCalled()
  })
})
