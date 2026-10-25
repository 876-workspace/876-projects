import express from 'express'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { errorHandler } from '../../../http/error-handler.js'

const service = vi.hoisted(() => ({
  create: vi.fn(),
  list: vi.fn(),
  openUpload: vi.fn(),
  createVersion: vi.fn(),
  retrieve: vi.fn(),
  resolve: vi.fn(),
  revoke: vi.fn(),
  destroy: vi.fn(),
  readContent: vi.fn(),
}))
vi.mock('../plan-artifacts.service.js', () => service)
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async () => ({
    id: 'prjten_test_1',
    organizationId: 'org_1',
  })),
}))
const { createPlanArtifactsRouter } =
  await import('../plan-artifacts.routes.js')
const base = '/v1/organizations/org_1/projects/prj_1/plan-artifacts'

async function request(
  method: string,
  suffix = '',
  body?: unknown,
  token = 'scoped-test-token'
) {
  const app = express()
  app.use(express.json())
  app.use(
    '/v1/organizations/:organizationId/projects/:projectId/plan-artifacts',
    createPlanArtifactsRouter()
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
        body: body === undefined ? undefined : JSON.stringify(body),
      }
    )
    return {
      status: response.status,
      headers: response.headers,
      body: response.headers.get('content-type')?.includes('application/json')
        ? await response.json()
        : await response.text(),
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('Plan artifact API', () => {
  it('guards reads and writes with service credentials', async () => {
    expect((await request('GET', '', undefined, 'wrong')).status).toBe(401)
    expect((await request('POST', '', { title: 'Viz' }, 'wrong')).status).toBe(
      401
    )
    expect(
      (await request('GET', '/art_1/versions/1/content', undefined, 'wrong'))
        .status
    ).toBe(401)
    expect(service.list).not.toHaveBeenCalled()
    expect(service.create).not.toHaveBeenCalled()
    expect(service.readContent).not.toHaveBeenCalled()
  })

  it('creates artifacts and lists summaries without bytes', async () => {
    service.create.mockResolvedValue({
      data: { object: 'projects.plan-artifact', id: 'art_1' },
      error: null,
    })
    service.list.mockResolvedValue({
      data: {
        rows: [{ object: 'projects.plan-artifact', id: 'art_1' }],
        hasMore: false,
      },
      error: null,
    })
    const created = await request('POST', '', { title: 'Viz' })
    expect(created.status).toBe(201)
    expect(service.create).toHaveBeenCalledWith('org_1', 'prj_1', {
      title: 'Viz',
      description: '',
    })
    const listed = await request('GET', '?limit=2&starting_after=art_0')
    expect(listed.status).toBe(200)
    expect(service.list).toHaveBeenCalledWith('org_1', 'prj_1', {
      limit: 2,
      startingAfter: 'art_0',
    })
    expect(listed.body.data).toMatchObject({ object: 'list', has_more: false })
  })

  it('rejects oversized list requests before querying', async () => {
    expect((await request('GET', '?limit=101')).status).toBe(400)
    expect(service.list).not.toHaveBeenCalled()
  })

  it('validates upload, version, and resolve inputs', async () => {
    service.openUpload.mockResolvedValue({ data: {}, error: null })
    service.createVersion.mockResolvedValue({ data: {}, error: null })
    service.resolve.mockResolvedValue({ data: {}, error: null })
    expect(
      (
        await request('POST', '/art_1/uploads', {
          contentType: 'application/javascript',
          sizeBytes: 10,
          fileName: 'evil.js',
        })
      ).status
    ).toBe(400)
    expect(
      (
        await request('POST', '/art_1/versions', {
          uploadSessionId: 'upl_1',
          fallbackText: '',
          searchableSummary: 's',
        })
      ).status
    ).toBe(400)
    expect((await request('GET', '/art_1/versions/latest')).status).toBe(400)
    expect(service.openUpload).not.toHaveBeenCalled()
    expect(service.createVersion).not.toHaveBeenCalled()
    expect(service.resolve).not.toHaveBeenCalled()

    const opened = await request('POST', '/art_1/uploads', {
      contentType: 'text/html',
      sizeBytes: 100,
      fileName: 'v.html',
    })
    expect(opened.status).toBe(201)
    expect(service.openUpload).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      'art_1',
      { contentType: 'text/html', sizeBytes: 100, fileName: 'v.html' },
      null
    )
  })

  it('serves version bytes with header-delivered CSP', async () => {
    const bytes = Buffer.from('<p>hi</p>')
    service.readContent.mockResolvedValue({
      data: {
        bytes,
        byteSize: bytes.byteLength,
        contentHash: 'abc',
        contentSecurityPolicy: "default-src 'none'; frame-ancestors 'none'",
      },
      error: null,
    })
    const response = await request('GET', '/art_1/versions/2/content')
    expect(response.status).toBe(200)
    expect(service.readContent).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      'art_1',
      2,
      null
    )
    expect(response.headers.get('content-type')).toContain('text/html')
    expect(response.headers.get('content-security-policy')).toContain(
      "default-src 'none'"
    )
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(response.headers.get('referrer-policy')).toBe('no-referrer')
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(response.body).toBe('<p>hi</p>')
  })

  it('renders content errors as JSON envelopes, never as HTML', async () => {
    service.readContent.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/artifact-revoked',
        message: 'revoked',
        httpStatus: 410,
      },
    })
    const response = await request('GET', '/art_1/versions/1/content')
    expect(response.status).toBe(410)
    expect(response.headers.get('content-type')).toContain('application/json')
    expect(response.body.error.code).toBe('projects/artifact-revoked')
    expect(response.body.error).not.toHaveProperty('httpStatus')
  })

  it('revokes and deletes through POST and DELETE', async () => {
    service.revoke.mockResolvedValue({ data: { id: 'art_1' }, error: null })
    service.destroy.mockResolvedValue({ data: { id: 'art_1' }, error: null })
    expect((await request('POST', '/art_1/revoke')).status).toBe(200)
    expect(service.revoke).toHaveBeenCalledWith('org_1', 'prj_1', 'art_1')
    expect((await request('DELETE', '/art_1')).status).toBe(200)
    expect(service.destroy).toHaveBeenCalledWith('org_1', 'prj_1', 'art_1')
  })
})
