import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  labels: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.requireAccess,
}))
vi.mock('@/features/projects/member-labels', () => ({
  loadMemberLabels: mocks.labels,
}))

const { GET } = await import('./route.js')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireAccess.mockResolvedValue({
    response: null,
    orgId: 'org_1',
    userId: 'user_1',
  })
  mocks.labels.mockResolvedValue({
    labels: {
      user_1: 'Ada Lovelace',
      user_2: 'Grace Hopper',
    },
    error: null,
  })
})

describe('GET /api/projects/[projectId]/members', () => {
  it('requires the client-portal module like the invite itself', async () => {
    await GET(new Request('http://localhost/x?q=ada'))
    expect(mocks.requireAccess).toHaveBeenCalledWith({
      module: 'client-portal',
      permission: 'projects.edit',
    })
  })

  it('rejects short queries without loading members', async () => {
    const response = await GET(new Request('http://localhost/x?q=a'))
    expect(response.status).toBe(422)
    expect(mocks.labels).not.toHaveBeenCalled()
  })

  it('returns matching member labels', async () => {
    const response = await GET(new Request('http://localhost/x?q=hopper'))
    expect(response.status).toBe(200)
    const payload = (await response.json()) as {
      data: { userId: string; label: string }[]
    }
    expect(payload.data).toEqual([{ userId: 'user_2', label: 'Grace Hopper' }])
  })

  it('returns 502 when member labels fail', async () => {
    mocks.labels.mockResolvedValue({
      labels: {},
      error: { message: 'Down.' },
    })
    const response = await GET(new Request('http://localhost/x?q=ada'))
    expect(response.status).toBe(502)
  })
})
