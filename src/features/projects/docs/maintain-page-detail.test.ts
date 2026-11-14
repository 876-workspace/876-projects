import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  sessionPageByKey: vi.fn(),
  servicePageByKey: vi.fn(),
  createClient: vi.fn(),
}))
vi.mock('@/lib/auth/session', () => ({
  getAuthSession: mocks.session,
  isSignedSession: (session: { user: unknown }) => session.user !== null,
}))
vi.mock('@/lib/configuration', () => ({
  projectsApiUrl: () => 'https://projects.example.test',
}))
vi.mock('@876/projects/session', () => ({
  createProjectsSessionClient: mocks.createClient,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { docs: { pageByKey: mocks.servicePageByKey } },
}))

const { readMaintainPageDetail } = await import('./maintain-page-detail')
const input = {
  orgId: 'org_1',
  projectId: 'prj_1',
  pageKey: 'billing/new',
  canMaintain: true,
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.session.mockResolvedValue({
    user: { id: 'usr_1' },
    accessToken: 'token_1',
  })
  mocks.sessionPageByKey.mockResolvedValue({ data: 'pending', error: null })
  mocks.servicePageByKey.mockResolvedValue({ data: 'published', error: null })
  mocks.createClient.mockReturnValue({
    docs: { pageByKey: mocks.sessionPageByKey },
  })
})

describe('readMaintainPageDetail', () => {
  it('reads pending content with the maintainer person token', async () => {
    const result = await readMaintainPageDetail(input)
    expect(mocks.createClient).toHaveBeenCalledWith({
      baseUrl: 'https://projects.example.test',
      accessToken: 'token_1',
    })
    expect(mocks.sessionPageByKey).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      'billing/new',
      { includePending: true }
    )
    expect(mocks.servicePageByKey).not.toHaveBeenCalled()
    expect(result.data).toBe('pending')
  })

  it('reads the ordinary reader detail without docs.maintain', async () => {
    const result = await readMaintainPageDetail({
      ...input,
      canMaintain: false,
    })
    expect(mocks.createClient).not.toHaveBeenCalled()
    expect(mocks.servicePageByKey).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      'billing/new'
    )
    expect(result.data).toBe('published')
  })

  it('falls back to the reader detail when there is no person token', async () => {
    mocks.session.mockResolvedValue({ user: { id: 'usr_1' } })
    const result = await readMaintainPageDetail(input)
    expect(mocks.createClient).not.toHaveBeenCalled()
    expect(result.data).toBe('published')
  })
})
