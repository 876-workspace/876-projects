import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  readUrl: vi.fn(),
  fetch: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.auth }))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    delivery: {
      agentArtifacts: { createHumanReadUrl: mocks.readUrl },
    },
  },
}))

const { GET } = await import('./route.js')

function get(kind = 'transcript', query = '') {
  return GET(
    new Request(`http://localhost/api/archive/${query ? `?${query}` : ''}`),
    {
      params: Promise.resolve({
        runId: 'imprun_1',
        kind,
        artifactId: 'artifact_1',
      }),
    }
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', mocks.fetch)
  mocks.auth.mockResolvedValue({
    response: null,
    orgId: 'org_1',
    userId: 'user_1',
  })
  mocks.readUrl.mockResolvedValue({
    data: {
      object: 'projects.agent-artifact-read-url',
      url: 'https://storage.example.test/signed',
      expiresAt: 1_800_000_060,
    },
    error: null,
  })
  mocks.fetch.mockResolvedValue(new Response('redacted archive'))
})

describe('human artifact read route', () => {
  it('checks the sensitive archive permission before requesting a read URL', async () => {
    mocks.auth.mockResolvedValue({
      response: new Response(null, { status: 403 }),
    })

    expect((await get()).status).toBe(403)
    expect(mocks.auth).toHaveBeenCalledWith({
      module: 'delivery',
      permission: 'delivery.transcripts',
    })
    expect(mocks.readUrl).not.toHaveBeenCalled()
  })

  it('streams redacted content without exposing the Storage URL', async () => {
    const response = await get('transcript')

    expect(mocks.readUrl).toHaveBeenCalledWith('org_1', {
      runId: 'imprun_1',
      kind: 'transcript',
      artifactId: 'artifact_1',
      actorUserId: 'user_1',
      action: 'view',
    })
    expect(mocks.fetch).toHaveBeenCalledWith(
      'https://storage.example.test/signed',
      { cache: 'no-store', redirect: 'error' }
    )
    expect(response.headers.get('content-type')).toBe(
      'text/plain; charset=utf-8'
    )
    expect(response.headers.get('content-disposition')).toContain('inline')
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(response.headers.get('location')).toBeNull()
    expect(await response.text()).toBe('redacted archive')
  })

  it('marks explicit human downloads as attachments', async () => {
    const response = await get('trace', 'download=1')
    expect(mocks.readUrl).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({ action: 'download' })
    )
    expect(response.headers.get('content-type')).toBe(
      'application/x-ndjson; charset=utf-8'
    )
    expect(response.headers.get('content-disposition')).toContain('attachment')
  })

  it('limits lazy previews to the first 128 KiB', async () => {
    const content = 'x'.repeat(150 * 1024)
    mocks.fetch.mockResolvedValue(new Response(content))

    const response = await get('transcript', 'preview=1')

    expect(response.headers.get('x-archive-preview-limit')).toBe('131072')
    expect((await response.text()).length).toBe(128 * 1024)
  })

  it('fails closed when Storage cannot provide the bytes', async () => {
    mocks.fetch.mockResolvedValue(new Response(null, { status: 403 }))
    const response = await get()
    expect(response.status).toBe(502)
    expect(await response.json()).toMatchObject({
      error: { message: 'Archived artifact could not be loaded.' },
    })
  })
})
