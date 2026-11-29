import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ access: vi.fn(), readContent: vi.fn() }))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.access }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { planArtifacts: { readContent: mocks.readContent } },
}))
const { GET } = await import('./route.js')
const context = (version: string) => ({
  params: Promise.resolve({
    projectId: 'prj_1',
    artifactRef: 'art_1',
    version,
  }),
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({
    orgId: 'org_1',
    userId: 'usr_1',
    response: null,
  })
  mocks.readContent.mockResolvedValue({
    data: {
      bytes: new TextEncoder().encode('<p>hi</p>'),
      contentType: 'text/html; charset=utf-8',
      contentSecurityPolicy: "default-src 'none'",
    },
    error: null,
  })
})

describe('Plan artifact content boundary', () => {
  it('streams bytes with the delivered policy and no store', async () => {
    const response = await GET(
      new Request('http://localhost/api'),
      context('2')
    )
    expect(response.status).toBe(200)
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'delivery',
      permission: 'projects.view',
    })
    expect(mocks.readContent).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      'art_1',
      2,
      'usr_1'
    )
    expect(response.headers.get('content-type')).toContain('text/html')
    expect(response.headers.get('content-security-policy')).toBe(
      "default-src 'none'"
    )
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(await response.text()).toBe('<p>hi</p>')
  })

  it('rejects non-numeric versions', async () => {
    const response = await GET(
      new Request('http://localhost/api'),
      context('latest')
    )
    expect(response.status).toBe(422)
    expect(mocks.readContent).not.toHaveBeenCalled()
  })

  it('renders revoked content as JSON with no bytes or credentials', async () => {
    mocks.readContent.mockResolvedValue({
      data: null,
      error: { code: 'projects/artifact-revoked', message: 'revoked' },
    })
    const response = await GET(
      new Request('http://localhost/api'),
      context('1')
    )
    expect(response.status).toBe(410)
    expect(response.headers.get('content-type')).toContain('application/json')
    const body = (await response.json()) as { error: Record<string, unknown> }
    expect(body.error.code).toBe('projects/artifact-revoked')
    expect(JSON.stringify(body)).not.toContain('x-876-service-token')
    expect(JSON.stringify(body)).not.toContain('signed')
  })
})
