import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createProjectsSessionClient } from './session.js'

function jsonResponse(body: unknown): Response {
  return {
    ok: true,
    status: 200,
    json: async () => body,
  } as Response
}

describe('session client', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    fetchMock.mockReset()
  })

  it('sends the user bearer and never the internal credential', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        data: {
          object: 'list',
          data: [],
          has_more: false,
          url: '',
          total_count: null,
        },
        error: null,
      })
    )
    const client = createProjectsSessionClient({
      baseUrl: 'https://projects.example',
      accessToken: 'mobile-token',
      fetch: fetchMock as unknown as typeof fetch,
    })

    await client.issues.list('org_1')

    expect(fetchMock).toHaveBeenCalledOnce()
    const [, init] = fetchMock.mock.calls[0] as [
      unknown,
      RequestInit & { headers: Record<string, string> },
    ]
    expect(init.headers.authorization).toBe('Bearer mobile-token')
    expect(init.headers).not.toHaveProperty('x-internal-key')
  })

  it('reports not-configured when no bearer is present', async () => {
    const client = createProjectsSessionClient({
      baseUrl: 'https://projects.example',
      fetch: fetchMock as unknown as typeof fetch,
    })

    const result = await client.issues.list('org_1')

    expect(result.error?.code).toBe('projects/not-configured')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('approves Docs with the verified person bearer', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          data: null,
          error: {
            code: 'projects/docs-approval-not-pending',
            message: 'Nothing on this page is waiting for approval.',
          },
        }),
        { status: 409 }
      )
    )
    const client = createProjectsSessionClient({
      baseUrl: 'https://projects.example',
      accessToken: 'person-token',
      fetch: fetchMock,
    })
    const result = await client.docs.approve('org', 'project', 'page/key')
    expect(result.error?.code).toBe('projects/docs-approval-not-pending')
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe(
      'https://projects.example/v1/organizations/org/projects/project/docs/pages/page%2Fkey/approve'
    )
    expect(init.method).toBe('POST')
    expect(init.headers.authorization).toBe('Bearer person-token')
    expect(init.headers).not.toHaveProperty('x-876-service-token')
  })

  it.each(['page', 'pageByKey'] as const)(
    'reads pending Docs through %s with the verified person bearer',
    async (method) => {
      fetchMock.mockResolvedValue(
        new Response(
          JSON.stringify({
            data: null,
            error: {
              code: 'projects/docs-approval-forbidden',
              message: 'Only a person who maintains Docs can approve a page.',
            },
          }),
          { status: 403 }
        )
      )
      const client = createProjectsSessionClient({
        baseUrl: 'https://projects.example',
        accessToken: 'person-token',
        fetch: fetchMock,
      })
      const result = await client.docs[method]('org', 'project', 'page/key', {
        includePending: true,
      })
      expect(result.data).toBeNull()
      expect(result.error?.code).toBe('projects/docs-approval-forbidden')
      expect(fetchMock).toHaveBeenCalledTimes(1)
      const [url, init] = fetchMock.mock.calls[0]
      const suffix =
        method === 'page'
          ? 'page%2Fkey?includePending=true'
          : 'by-key?key=page%2Fkey&includePending=true'
      expect(url).toBe(
        `https://projects.example/v1/organizations/org/projects/project/docs/pages/${suffix}`
      )
      expect(init.method).toBe('GET')
      expect(init.headers.authorization).toBe('Bearer person-token')
      expect(init.headers).not.toHaveProperty('x-876-service-token')
    }
  )

  it('exposes the session-opened resources', () => {
    const client = createProjectsSessionClient({
      baseUrl: 'http://localhost:4030',
      accessToken: 'token',
    })
    expect(Object.keys(client).sort()).toEqual(
      [
        'comments',
        'docs',
        'issues',
        'myWork',
        'notifications',
        'projects',
        'teams',
      ].sort()
    )
  })
})
