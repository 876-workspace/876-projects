import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDocumentsClient } from './client'
import type { DocumentRenderRequest } from './render-payload'

const client = createDocumentsClient({
  baseUrl: 'http://documents.test/',
  apiKey: 'secret',
  requestId: 'req-1',
})
const request = { filename: 'INV-1.pdf' } as DocumentRenderRequest
const headers = {
  'content-type': 'application/pdf',
  'x-document-page-count': '2',
  'x-document-sha256': 'a'.repeat(64),
}
afterEach(() => vi.unstubAllGlobals())
describe('documents client', () => {
  it('parses bytes and metadata', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(new Uint8Array([37, 80, 68, 70]), { headers })
      )
    vi.stubGlobal('fetch', fetchMock)
    const result = await client.render(request)
    expect(result.data).toEqual({
      bytes: new Uint8Array([37, 80, 68, 70]),
      pageCount: 2,
      sha256: 'a'.repeat(64),
      renderer: null,
    })
    expect(fetchMock.mock.calls[0]?.[1].headers['x-request-id']).toBe('req-1')
  })
  it('reports the renderer version when the service sends one', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(new Uint8Array([37, 80, 68, 70]), {
          headers: { ...headers, 'x-document-renderer': 'documents-api/1' },
        })
      )
    )
    const result = await client.render(request)
    expect(result.data?.renderer).toBe('documents-api/1')
  })
  it('returns non-2xx error as a value without status', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          Response.json(
            {
              data: null,
              error: {
                code: 'documents/unauthorized',
                message: 'Unauthorized.',
                httpStatus: 401,
              },
            },
            { status: 401 }
          )
        )
    )
    const result = await client.render(request)
    expect(result.error).toEqual({
      code: 'documents/unauthorized',
      message: 'Unauthorized.',
    })
  })
  it('returns unreachable on network failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    expect((await client.render(request)).error?.code).toBe(
      'documents/unreachable'
    )
  })
  it('rejects incorrect content type', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response('bad', {
            headers: { ...headers, 'content-type': 'text/html' },
          })
        )
    )
    expect((await client.render(request)).error?.code).toBe(
      'documents/invalid-response'
    )
  })
  it('parses ZIP batch output', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(new Uint8Array([1, 2]), {
            headers: { ...headers, 'content-type': 'application/zip' },
          })
        )
    )
    const result = await client.renderBatch({
      items: [request],
      mode: 'zip',
      filename: 'all.zip',
    })
    expect(result.data?.contentType).toBe('application/zip')
  })
})
