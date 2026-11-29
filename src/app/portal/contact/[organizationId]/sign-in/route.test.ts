import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GET } from './route'

const verifyLink = vi.hoisted(() => vi.fn())

vi.mock('@/lib/clients/credential', () => ({
  getServiceCredential: () => ({}),
}))
vi.mock('@/lib/configuration', () => ({
  projectsApiUrl: () => 'https://api.projects.test',
}))
vi.mock('@876/projects/service', () => ({
  createProjectsServiceClient: () => ({ contactPortal: { verifyLink } }),
}))

const params = Promise.resolve({ organizationId: 'org_1' })
const signIn = (query: string) =>
  GET(
    new NextRequest(
      `https://projects.test/portal/contact/org_1/sign-in${query}`
    ),
    { params }
  )

describe('contact portal sign-in', () => {
  beforeEach(() => verifyLink.mockReset())

  it('exchanges a token for an HTTP-only cookie scoped to the organization portal', async () => {
    verifyLink.mockResolvedValue({
      data: { sessionToken: 'contact-session', expiresAt: 2_000_000_000 },
      error: null,
    })
    const response = await signIn('?token=one-time-link')
    expect(verifyLink).toHaveBeenCalledWith('org_1', 'one-time-link')
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe(
      'https://projects.test/portal/contact/org_1'
    )
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.cookies.get('projects-contact-session')).toMatchObject({
      value: 'contact-session',
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/portal/contact/org_1',
    })
  })

  it('shows the expired-link state without minting a cookie when verification is denied', async () => {
    verifyLink.mockResolvedValue({
      data: null,
      error: { code: 'projects/customers-portal-link-invalid' },
    })
    const response = await signIn('?token=expired-link')
    expect(response.headers.get('location')).toBe(
      'https://projects.test/portal/contact/org_1?link=invalid'
    )
    expect(response.headers.get('set-cookie')).toBeNull()
  })
})
