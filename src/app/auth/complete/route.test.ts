import { NextRequest } from 'next/server'
import { beforeEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ home: vi.fn(), redirect: vi.fn() }))
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }))
vi.mock('@/lib/auth/session', () => ({
  getAuthSession: async () => ({ user: { id: 'usr_1' } }),
  isSignedSession: () => true,
}))
vi.mock('@/lib/auth/context', () => ({
  getProjectsContextResult: async () => ({
    status: 'ok',
    context: { orgId: 'org_1', userId: 'usr_1', accessStatus: 'active' },
  }),
}))
vi.mock('@/lib/personalization/home-destination', () => ({ preferredHomeHref: mocks.home }))
import { GET } from './route'

beforeEach(() => {
  vi.resetAllMocks()
  mocks.home.mockResolvedValue('/my-work')
  mocks.redirect.mockImplementation((href: string) => { throw new Error(href) })
})

it('uses the personal landing page for the default completion route', async () => {
  await expect(GET(new NextRequest('https://projects.example/auth/complete'))).rejects.toThrow('/my-work')
  expect(mocks.home).toHaveBeenCalledWith(expect.objectContaining({ orgId: 'org_1', userId: 'usr_1' }))
})

it('preserves a requested deep link without consulting the preference', async () => {
  await expect(GET(new NextRequest('https://projects.example/auth/complete?returnTo=%2Fissues%2FPROJ-1')))
    .rejects.toThrow('/issues/PROJ-1')
  expect(mocks.home).not.toHaveBeenCalled()
})
