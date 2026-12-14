import type { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getAuthSession: vi.fn(),
  cookies: vi.fn(),
  listRouting: vi.fn(),
  createOrg: vi.fn(),
  createSubscription: vi.fn(),
  ensureTenant: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn() }))
vi.mock('next/headers', () => ({ cookies: mocks.cookies }))
vi.mock('@/lib/auth/session', () => ({
  getAuthSession: mocks.getAuthSession,
  isSignedSession: (s: unknown) => Boolean(s && typeof s === 'object' && 'user' in s),
}))
vi.mock('@/lib/clients/platform', () => ({
  getPlatformClient: async () => ({
    memberships: { listRouting: mocks.listRouting },
    organizations: { create: mocks.createOrg },
    subscriptions: { create: mocks.createSubscription },
  }),
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    tenants: { ensure: mocks.ensureTenant },
  },
}))

const { POST } = await import('./route.js')

function req(body: unknown): NextRequest {
  return new Request('http://localhost/api/onboarding/organization', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }) as unknown as NextRequest
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getAuthSession.mockResolvedValue({
    user: { id: 'usr_1', orgId: 'org_a' },
    accessToken: 'tok_1',
  })
  mocks.cookies.mockResolvedValue({ get: () => undefined })
  mocks.createOrg.mockResolvedValue({ data: { id: 'org_new' }, error: null })
  mocks.createSubscription.mockResolvedValue({
    data: { id: 'sub_1', status: 'active' },
    error: null,
  })
  mocks.ensureTenant.mockResolvedValue({
    data: { id: 'prjten_1' },
    error: null,
  })
})

describe('POST /api/onboarding/organization', () => {
  it('activates 876-projects and ensures tenant for the active-org cookie organization', async () => {
    mocks.cookies.mockResolvedValue({
      get: (name: string) =>
        name === 'crm_active_org' ? { value: 'org_b' } : undefined,
    })
    mocks.listRouting.mockResolvedValue({
      data: {
        data: [
          {
            status: 'active',
            role: 'super-admin',
            organization: { id: 'org_a', status: 'active' },
          },
          {
            status: 'active',
            role: 'admin',
            organization: { id: 'org_b', status: 'active' },
          },
        ],
      },
      error: null,
    })

    const res = await POST(req({}))
    expect(res.status).toBe(200)
    expect(mocks.createSubscription).toHaveBeenCalledWith('org_b', {
      appSlug: '876-projects',
    })
    expect(mocks.ensureTenant).toHaveBeenCalledWith('org_b', {
      onboarding: true,
    })
  })

  it('creates a new organization, activates 876-projects, and ensures tenant with onboarding defaults', async () => {
    mocks.listRouting.mockResolvedValue({ data: { data: [] }, error: null })

    const res = await POST(req({ name: 'Acme Labs' }))
    expect(res.status).toBe(200)
    expect(mocks.createOrg).toHaveBeenCalledWith({
      creatorUserId: 'usr_1',
      name: 'Acme Labs',
    })
    expect(mocks.createSubscription).toHaveBeenCalledWith('org_new', {
      appSlug: '876-projects',
    })
    expect(mocks.ensureTenant).toHaveBeenCalledWith('org_new', {
      onboarding: true,
    })
  })

  it('passes a validated preference profile only for a newly created organization', async () => {
    mocks.listRouting.mockResolvedValue({ data: { data: [] }, error: null })
    let res = await POST(req({ name: 'Acme Labs', preferenceProfile: 'minimal-reporting' }))
    expect(res.status).toBe(200)
    expect(mocks.ensureTenant).toHaveBeenLastCalledWith('org_new', {
      onboarding: true, preferenceProfile: 'minimal-reporting',
    })
    mocks.listRouting.mockResolvedValue({ data: { data: [{
      status: 'active', role: 'admin', organization: { id: 'org_existing', status: 'active' },
    }] }, error: null })
    res = await POST(req({ preferenceProfile: 'detailed-engineering' }))
    expect(res.status).toBe(200)
    expect(mocks.ensureTenant).toHaveBeenLastCalledWith('org_existing', { onboarding: true })
  })

  it('rejects unknown preference profiles before creating or enabling an organization', async () => {
    const res = await POST(req({ name: 'Acme Labs', preferenceProfile: 'not-a-profile' }))
    expect(res.status).toBe(422)
    expect(mocks.createOrg).not.toHaveBeenCalled()
    expect(mocks.ensureTenant).not.toHaveBeenCalled()
  })

  it('forbids non-admin members from activating 876-projects on an existing org', async () => {
    mocks.listRouting.mockResolvedValue({
      data: {
        data: [
          {
            status: 'active',
            role: 'staff',
            organization: { id: 'org_a', status: 'active' },
          },
        ],
      },
      error: null,
    })

    const res = await POST(req({}))
    expect(res.status).toBe(403)
    expect(mocks.createSubscription).not.toHaveBeenCalled()
    expect(mocks.ensureTenant).not.toHaveBeenCalled()
  })
})
