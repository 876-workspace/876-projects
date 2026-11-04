import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../request.js', () => ({ request: vi.fn() }))

import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import { recordAttachmentListEnvelopeSchema } from '../record-attachments.js'
import { createRecordAttachmentsResource } from './record-attachments.js'

import { testCredential } from '../test-credential.js'

describe('record attachments resource', () => {
  const resource = createRecordAttachmentsResource(
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
  )
  const requestMock = vi.mocked(request)

  beforeEach(() => requestMock.mockReset())

  it('lists record attachments for a resource', async () => {
    await resource.list('org_1', {
      resourceType: 'issue',
      resourceId: 'iss_1',
      includeComments: true,
    })

    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org_1/record-attachments?resourceType=issue&resourceId=iss_1&includeComments=true',
        signal: undefined,
      },
      recordAttachmentListEnvelopeSchema
    )
  })

  it('forwards entry limits and resume cursors', async () => {
    await resource.list('org_1', {
      resourceType: 'issue',
      resourceId: 'iss_1',
      includeComments: true,
      limit: 5,
      cursor: 'cursor_1',
    })

    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org_1/record-attachments?resourceType=issue&resourceId=iss_1&includeComments=true&limit=5&cursor=cursor_1',
        signal: undefined,
      },
      recordAttachmentListEnvelopeSchema
    )
  })

  it('omits the comment flag when not requested', async () => {
    await resource.list('org_1', {
      resourceType: 'comment',
      resourceId: 'cmt_1',
    })

    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org_1/record-attachments?resourceType=comment&resourceId=cmt_1',
        signal: undefined,
      },
      recordAttachmentListEnvelopeSchema
    )
  })

  it('reads content bytes with the delivered content type', async () => {
    const bytes = new TextEncoder().encode('raw-bytes')
    const fetch = vi.fn(async () => ({
      ok: true,
      headers: new Headers({ 'content-type': 'image/png' }),
      arrayBuffer: async () => bytes.buffer as ArrayBuffer,
    }))
    const withFetch = createRecordAttachmentsResource(
      buildRuntime({
        baseUrl: 'https://api.example',
        credential: testCredential().credential,
        fetch: fetch as never,
      })
    )

    const result = await withFetch.readContent(
      'org_1',
      'file_1',
      { resourceType: 'issue', resourceId: 'iss_1' },
      'usr_1'
    )

    expect(result.error).toBeNull()
    expect(result.data?.contentType).toBe('image/png')
    expect(new TextDecoder().decode(result.data?.bytes)).toBe('raw-bytes')
    expect(fetch).toHaveBeenCalledWith(
      'https://api.example/v1/organizations/org_1/record-attachments/file_1/content?resourceType=issue&resourceId=iss_1',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({
          'x-876-actor-user-id': 'usr_1',
          'x-876-service-token': 'tok_test_projects',
        }),
      })
    )
  })

  it('requests text windows by offset and parses the range', async () => {
    const bytes = new TextEncoder().encode('second-window')
    const fetch = vi.fn(async () => ({
      ok: true,
      headers: new Headers({
        'content-type': 'text/plain',
        'content-range': 'bytes 98304-98316/98317',
      }),
      arrayBuffer: async () => bytes.buffer as ArrayBuffer,
    }))
    const withFetch = createRecordAttachmentsResource(
      buildRuntime({
        baseUrl: 'https://api.example',
        credential: testCredential().credential,
        fetch: fetch as never,
      })
    )

    const result = await withFetch.readContent(
      'org_1',
      'file_2',
      { resourceType: 'issue', resourceId: 'iss_1', offset: 98304 },
      'usr_1'
    )

    expect(result.error).toBeNull()
    expect(result.data?.startOffset).toBe(98304)
    expect(result.data?.totalBytes).toBe(98317)
    expect(result.data?.nextOffset).toBeNull()
    expect(fetch).toHaveBeenCalledWith(
      'https://api.example/v1/organizations/org_1/record-attachments/file_2/content?resourceType=issue&resourceId=iss_1&offset=98304',
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('derives the resume offset from a partial range', async () => {
    const bytes = new TextEncoder().encode('first-window')
    const fetch = vi.fn(async () => ({
      ok: true,
      headers: new Headers({
        'content-type': 'text/plain',
        'content-range': 'bytes 0-11/200',
      }),
      arrayBuffer: async () => bytes.buffer as ArrayBuffer,
    }))
    const withFetch = createRecordAttachmentsResource(
      buildRuntime({
        baseUrl: 'https://api.example',
        credential: testCredential().credential,
        fetch: fetch as never,
      })
    )

    const result = await withFetch.readContent('org_1', 'file_2', {
      resourceType: 'issue',
      resourceId: 'iss_1',
    })

    expect(result.error).toBeNull()
    expect(result.data?.startOffset).toBe(0)
    expect(result.data?.totalBytes).toBe(200)
    expect(result.data?.nextOffset).toBe(12)
  })

  it('treats a missing range as one complete window', async () => {
    const bytes = new TextEncoder().encode('raw-bytes')
    const fetch = vi.fn(async () => ({
      ok: true,
      headers: new Headers({ 'content-type': 'image/png' }),
      arrayBuffer: async () => bytes.buffer as ArrayBuffer,
    }))
    const withFetch = createRecordAttachmentsResource(
      buildRuntime({
        baseUrl: 'https://api.example',
        credential: testCredential().credential,
        fetch: fetch as never,
      })
    )

    const result = await withFetch.readContent('org_1', 'file_1', {
      resourceType: 'issue',
      resourceId: 'iss_1',
    })

    expect(result.error).toBeNull()
    expect(result.data?.startOffset).toBe(0)
    expect(result.data?.totalBytes).toBe(bytes.byteLength)
    expect(result.data?.nextOffset).toBeNull()
  })

  it('maps content errors to client envelopes without bytes', async () => {
    const fetch = vi.fn(async () => ({
      ok: false,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({
        data: null,
        error: {
          code: 'projects/record-attachment-not-found',
          message: 'missing',
        },
      }),
    }))
    const withFetch = createRecordAttachmentsResource(
      buildRuntime({
        baseUrl: 'https://api.example',
        credential: testCredential().credential,
        fetch: fetch as never,
      })
    )

    const result = await withFetch.readContent('org_1', 'file_1', {
      resourceType: 'issue',
      resourceId: 'iss_1',
    })

    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({
      code: 'projects/record-attachment-not-found',
    })
  })
})
