/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./request.js', () => ({ request: vi.fn() }))
vi.mock('./signed-upload.js', () => ({
  putToSignedUrl: vi.fn(),
  signedUploadFailure: vi.fn((status: number) => ({
    code: 'storage/provider-error',
    message: `refused (${status})`,
  })),
}))
import { request } from './request.js'
import { putToSignedUrl } from './signed-upload.js'
import { planArtifactsClient } from './plan-artifacts.js'

const mockRequest = vi.mocked(request)
const mockPut = vi.mocked(putToSignedUrl)

beforeEach(() => {
  vi.clearAllMocks()
})

describe('plan artifacts browser client', () => {

  it('publishes a file through session, signed PUT, and publish', async () => {
    mockRequest
      .mockResolvedValueOnce({
        data: {
          sessionId: 'upl_1',
          uploadUrl: 'https://r2.example/signed',
          uploadBody: 'raw',
          method: 'PUT',
          headers: {},
          expiresAt: 1,
        },
        error: null,
      })
      .mockResolvedValueOnce({ data: { version: 2 }, error: null })
    mockPut.mockResolvedValue({ ok: true, status: 200 })
    const file = new File(['<p>hi</p>'], 'v.html', { type: 'text/html' })
    const result = await planArtifactsClient.publishFile({
      projectId: 'prj_1',
      artifactRef: 'art_1',
      file,
      fallbackText: 'fallback',
      searchableSummary: 'summary',
      expectedVersion: 1,
    })
    expect(result.error).toBeNull()
    expect(mockRequest).toHaveBeenCalledTimes(2)
    expect(mockRequest.mock.calls[0]?.[0]).toBe(
      '/api/projects/prj_1/plan-artifacts/art_1/uploads'
    )
    expect(mockRequest.mock.calls[0]?.[1]).toMatchObject({
      body: JSON.stringify({
        contentType: 'text/html',
        sizeBytes: file.size,
        fileName: 'v.html',
      }),
    })
    expect(mockPut).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: 'upl_1' }),
      file,
      undefined
    )
    expect(mockRequest.mock.calls[1]?.[1]).toMatchObject({
      body: JSON.stringify({
        uploadSessionId: 'upl_1',
        fallbackText: 'fallback',
        searchableSummary: 'summary',
        expectedVersion: 1,
      }),
    })
  })

  it('stops before publish when the signed PUT fails', async () => {
    mockRequest.mockResolvedValueOnce({
      data: { sessionId: 'upl_1' },
      error: null,
    })
    mockPut.mockResolvedValue({ ok: false, status: 403 })
    const result = await planArtifactsClient.publishFile({
      projectId: 'prj_1',
      artifactRef: 'art_1',
      file: new File(['x'], 'v.html', { type: 'text/html' }),
      fallbackText: 'fallback',
      searchableSummary: 'summary',
    })
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('storage/provider-error')
    expect(mockRequest).toHaveBeenCalledTimes(1)
  })
})
