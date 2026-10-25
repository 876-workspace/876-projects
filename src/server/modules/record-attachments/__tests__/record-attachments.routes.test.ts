import express from 'express'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { errorHandler } from '../../../http/error-handler.js'

const service = vi.hoisted(() => ({
  list: vi.fn(),
  readContent: vi.fn(),
}))
vi.mock('../record-attachments.service.js', () => service)
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async () => ({
    id: 'prjten_test_1',
    organizationId: 'org_1',
  })),
}))
const { createRecordAttachmentsRouter } =
  await import('../record-attachments.routes.js')
const base = '/v1/organizations/org_1/record-attachments'

async function request(
  method: string,
  suffix = '',
  token = 'scoped-test-token'
) {
  const app = express()
  app.use(express.json())
  app.use(
    '/v1/organizations/:organizationId/record-attachments',
    createRecordAttachmentsRouter()
  )
  app.use(errorHandler)
  const server = app.listen(0)
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No port')
  try {
    const response = await fetch(
      `http://127.0.0.1:${address.port}${base}${suffix}`,
      {
        method,
        headers: {
          'content-type': 'application/json',
          'x-876-service-token': token,
        },
      }
    )
    const contentType = response.headers.get('content-type') ?? ''
    return {
      status: response.status,
      headers: response.headers,
      body: contentType.includes('application/json')
        ? await response.json()
        : await response.arrayBuffer(),
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('Record attachment API', () => {
  it('guards reads with service credentials', async () => {
    const query = '?resourceType=issue&resourceId=iss_1'
    expect((await request('GET', query, 'wrong')).status).toBe(401)
    expect(
      (await request('GET', '/file_1/content' + query, 'wrong')).status
    ).toBe(401)
    expect(service.list).not.toHaveBeenCalled()
    expect(service.readContent).not.toHaveBeenCalled()
  })

  it('lists record attachments for a resolved record', async () => {
    service.list.mockResolvedValue({
      data: {
        attachments: [],
        commentAttachments: [],
        truncated: false,
        unavailableCount: 0,
      },
      error: null,
    })

    const response = await request(
      'GET',
      '?resourceType=issue&resourceId=iss_1&includeComments=true'
    )

    expect(response.status).toBe(200)
    expect(service.list).toHaveBeenCalledWith(
      'org_1',
      { resourceType: 'issue', resourceId: 'iss_1', includeComments: true },
      null
    )
    expect(response.body.data.truncated).toBe(false)
  })

  it('rejects unknown resource types before querying', async () => {
    const response = await request('GET', '?resourceType=run&resourceId=run_1')

    expect(response.status).toBe(400)
    expect(service.list).not.toHaveBeenCalled()
  })

  it('forwards entry limits and resume cursors to the service', async () => {
    service.list.mockResolvedValue({
      data: {
        attachments: [],
        commentAttachments: [],
        truncated: true,
        truncationReason: 'entry-limit',
        nextCursor: 'cursor_2',
        unavailableCount: 0,
      },
      error: null,
    })

    const response = await request(
      'GET',
      '?resourceType=issue&resourceId=iss_1&includeComments=true&limit=5&cursor=cursor_1'
    )

    expect(response.status).toBe(200)
    expect(service.list).toHaveBeenCalledWith(
      'org_1',
      {
        resourceType: 'issue',
        resourceId: 'iss_1',
        includeComments: true,
        limit: 5,
        cursor: 'cursor_1',
      },
      null
    )
    expect(response.body.data.nextCursor).toBe('cursor_2')
  })

  it('rejects out-of-range entry limits before querying', async () => {
    const response = await request(
      'GET',
      '?resourceType=issue&resourceId=iss_1&limit=500'
    )

    expect(response.status).toBe(400)
    expect(service.list).not.toHaveBeenCalled()
  })

  it('maps invalid cursors to a 400 contract error', async () => {
    service.list.mockResolvedValue({
      data: null,
      error: {
        code: 'invalid_cursor',
        message:
          'The attachment cursor is invalid or belongs to another request.',
        httpStatus: 400,
      },
    })

    const response = await request(
      'GET',
      '?resourceType=issue&resourceId=iss_1&cursor=bogus'
    )

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('invalid_cursor')
  })

  it('streams attachment bytes with safe headers', async () => {
    service.readContent.mockResolvedValue({
      data: {
        fileId: 'file_1',
        contentType: 'image/png',
        sizeBytes: 4,
        bytes: Buffer.from([137, 80, 78, 71]),
        startOffset: 0,
      },
      error: null,
    })

    const response = await request(
      'GET',
      '/file_1/content?resourceType=issue&resourceId=iss_1'
    )

    expect(response.status).toBe(200)
    expect(service.readContent).toHaveBeenCalledWith(
      'org_1',
      'file_1',
      { resourceType: 'issue', resourceId: 'iss_1' },
      null
    )
    expect(response.headers.get('content-type')).toContain('image/png')
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(response.headers.get('content-range')).toBe('bytes 0-3/4')
    expect(new Uint8Array(response.body as ArrayBuffer)).toEqual(
      new Uint8Array([137, 80, 78, 71])
    )
  })

  it('serves text windows as partial content with ranges', async () => {
    service.readContent.mockResolvedValue({
      data: {
        fileId: 'file_2',
        contentType: 'text/plain',
        sizeBytes: 200,
        bytes: Buffer.from('window-bytes'),
        startOffset: 96,
      },
      error: null,
    })

    const response = await request(
      'GET',
      '/file_2/content?resourceType=issue&resourceId=iss_1&offset=96'
    )

    expect(response.status).toBe(206)
    expect(service.readContent).toHaveBeenCalledWith(
      'org_1',
      'file_2',
      { resourceType: 'issue', resourceId: 'iss_1', offset: 96 },
      null
    )
    expect(response.headers.get('content-range')).toBe('bytes 96-107/200')
  })

  it('rejects negative offsets before querying', async () => {
    const response = await request(
      'GET',
      '/file_1/content?resourceType=issue&resourceId=iss_1&offset=-5'
    )

    expect(response.status).toBe(400)
    expect(service.readContent).not.toHaveBeenCalled()
  })

  it('maps service errors to status and envelope', async () => {
    service.readContent.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/record-attachment-not-found',
        message: 'The record attachment could not be found.',
        httpStatus: 404,
      },
    })

    const response = await request(
      'GET',
      '/file_missing/content?resourceType=issue&resourceId=iss_1'
    )

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe(
      'projects/record-attachment-not-found'
    )
  })
})
