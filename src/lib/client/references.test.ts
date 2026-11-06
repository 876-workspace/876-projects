import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createReferenceResolver } from './references.js'

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

const fetchMock = vi.fn<typeof globalThis.fetch>()

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', fetchMock)
})

describe('createReferenceResolver', () => {
  it('resolves issues with identifier, link, and status', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        data: {
          id: 'iss_9',
          identifier: 'PRJ-9',
          title: 'Login bug',
          status: 'in-progress',
        },
        error: null,
      })
    )
    const resolve = createReferenceResolver()
    const result = await resolve('issue', 'iss_9')
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/issues/iss_9')
    expect(result).toEqual({
      title: 'PRJ-9 · Login bug',
      url: '/issues/iss_9',
      status: 'in-progress',
      identifier: 'PRJ-9',
    })
  })

  it('resolves goals by key and name', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        data: { id: 'ms_2', key: 'M2', name: 'Auth', status: 'active' },
        error: null,
      })
    )
    const resolve = createReferenceResolver()
    await expect(resolve('goal', 'ms_2')).resolves.toEqual({
      title: 'M2 · Auth',
      url: '/goals/ms_2',
      status: 'active',
    })
  })

  it('resolves runs by number and title', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        data: { id: 'run_3', number: 3, title: 'Seed', status: 'running' },
        error: null,
      })
    )
    const resolve = createReferenceResolver()
    await expect(resolve('run', 'run_3')).resolves.toEqual({
      title: '#3 · Seed',
      url: '/delivery/runs/run_3',
      status: 'running',
    })
  })

  it('returns null for errors, unknown types, and empty bodies', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ data: null, error: { code: 'x', message: 'gone' } })
    )
    const resolve = createReferenceResolver()
    await expect(resolve('issue', 'iss_gone')).resolves.toBeNull()
    await expect(resolve('software-entity', ' swe_1')).resolves.toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
