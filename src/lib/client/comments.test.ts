import { beforeEach, describe, expect, it, vi } from 'vitest'

import { commentsClient } from './projects.js'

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

function lastCall(): { url: unknown; init: RequestInit | undefined } {
  const call = fetchMock.mock.calls[0]
  if (!call) throw new Error('expected fetch to be called')
  return { url: call[0], init: call[1] }
}

describe('commentsClient.create', () => {

  it('returns a shared error value when the network is unreachable', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))

    const result = await commentsClient.create({
      issueRef: 'CONSOLE-12',
      body: 'Note',
    })

    expect(result.data).toBeNull()
    expect(result.error).not.toBeNull()
  })
})

describe('commentsClient.update', () => {

  it('encodes comment ids that are unsafe in a path', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        data: { object: 'projects.comment', id: 'cmt 1' },
        error: null,
      })
    )

    await commentsClient.update('cmt 1/x', {
      issueRef: 'CONSOLE-12',
      body: 'Revised plan',
    })

    expect(lastCall().url).toBe('/api/comments/cmt%201%2Fx')
  })
})

describe('commentsClient.delete', () => {

  it('encodes both the comment id and the issue reference', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        data: { object: 'projects.comment', id: 'cmt 1', deleted: true },
        error: null,
      })
    )

    await commentsClient.delete('cmt 1', 'CONSOLE 12')

    expect(lastCall().url).toBe('/api/comments/cmt%201?issueRef=CONSOLE%2012')
  })
})
