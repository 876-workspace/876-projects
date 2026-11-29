import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  list: vi.fn(),
  create: vi.fn(),
  resolve: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.access,
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: {
    plans: {
      feedback: {
        list: mocks.list,
        create: mocks.create,
        resolve: mocks.resolve,
      },
    },
  },
}))

const { GET, POST } = await import('./route.js')
const { POST: POSTResolve } = await import('./[feedbackId]/resolve/route.js')

const context = {
  params: Promise.resolve({ projectId: 'prj_1', planId: 'plan_1' }),
}

const resolveContext = {
  params: Promise.resolve({
    projectId: 'prj_1',
    planId: 'plan_1',
    feedbackId: 'fb_1',
  }),
}

const request = (url: string, method = 'GET', body?: unknown) =>
  new Request(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({
    orgId: 'org_1',
    userId: 'usr_1',
    response: null,
  })
  mocks.list.mockResolvedValue({ data: { data: [] }, error: null })
  mocks.create.mockResolvedValue({ data: { id: 'fb_1' }, error: null })
  mocks.resolve.mockResolvedValue({ data: { id: 'fb_1' }, error: null })
})

describe('Plan feedback collection boundary', () => {
  it('lists feedback with view permission and optional revisionId', async () => {
    const response = await GET(
      request(
        'http://localhost/api/projects/prj_1/plans/plan_1/feedback?revisionId=wrv_1'
      ),
      context
    )
    expect(response.status).toBe(200)
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'delivery',
      permission: 'projects.view',
    })
    expect(mocks.list).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      'plan_1',
      expect.objectContaining({
        revisionId: 'wrv_1',
        signal: expect.any(AbortSignal),
      })
    )
    expect(response.headers.get('Cache-Control')).toBe('private, no-store')
  })

  it('lists feedback without revisionId query param', async () => {
    const response = await GET(
      request('http://localhost/api/projects/prj_1/plans/plan_1/feedback'),
      context
    )
    expect(response.status).toBe(200)
    expect(mocks.list).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      'plan_1',
      expect.objectContaining({
        revisionId: undefined,
      })
    )
  })

  it('rejects invalid query parameters', async () => {
    const response = await GET(
      request(
        'http://localhost/api/projects/prj_1/plans/plan_1/feedback?revisionId='
      ),
      context
    )
    expect(response.status).toBe(422)
    expect(mocks.list).not.toHaveBeenCalled()
  })

  it('creates feedback with view permission and session userId', async () => {
    const feedbackInput = {
      revisionId: 'wrv_1',
      blockId: 'blk_1',
      kind: 'comment' as const,
      payload: { contentFormat: 'markdown', body: 'Looks good' },
    }
    const response = await POST(
      request(
        'http://localhost/api/projects/prj_1/plans/plan_1/feedback',
        'POST',
        feedbackInput
      ),
      context
    )
    expect(response.status).toBe(201)
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'delivery',
      permission: 'projects.view',
    })
    expect(mocks.create).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      'plan_1',
      expect.objectContaining({
        revisionId: 'wrv_1',
        blockId: 'blk_1',
        kind: 'comment',
        authorUserId: 'usr_1',
      })
    )
  })

  it('refuses client-supplied authorUserId in feedback creation', async () => {
    const response = await POST(
      request(
        'http://localhost/api/projects/prj_1/plans/plan_1/feedback',
        'POST',
        {
          revisionId: 'wrv_1',
          blockId: 'blk_1',
          kind: 'comment',
          payload: { body: 'Injected' },
          authorUserId: 'usr_other',
        }
      ),
      context
    )
    expect(response.status).toBe(422)
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('rejects invalid feedback creation input', async () => {
    const response = await POST(
      request(
        'http://localhost/api/projects/prj_1/plans/plan_1/feedback',
        'POST',
        {
          revisionId: '',
          blockId: '',
          kind: 'invalid-kind',
        }
      ),
      context
    )
    expect(response.status).toBe(422)
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('maps service errors on create to HTTP statuses', async () => {
    mocks.create.mockResolvedValue({
      data: null,
      error: { code: 'projects/plan-feedback-not-found', message: 'Not found' },
    })
    const response = await POST(
      request(
        'http://localhost/api/projects/prj_1/plans/plan_1/feedback',
        'POST',
        {
          revisionId: 'wrv_1',
          blockId: 'blk_1',
          kind: 'decision',
          payload: { optionId: 'opt_1' },
        }
      ),
      context
    )
    expect(response.status).toBe(404)
  })
})

describe('Plan feedback resolve boundary', () => {
  it('resolves feedback with edit permission', async () => {
    const response = await POSTResolve(
      request(
        'http://localhost/api/projects/prj_1/plans/plan_1/feedback/fb_1/resolve',
        'POST',
        { revisionId: 'wrv_2' }
      ),
      resolveContext
    )
    expect(response.status).toBe(200)
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'delivery',
      permission: 'projects.edit',
    })
    expect(mocks.resolve).toHaveBeenCalledWith('org_1', 'prj_1', 'fb_1', {
      revisionId: 'wrv_2',
    })
  })

  it('rejects invalid resolve payload', async () => {
    const response = await POSTResolve(
      request(
        'http://localhost/api/projects/prj_1/plans/plan_1/feedback/fb_1/resolve',
        'POST',
        { revisionId: '' }
      ),
      resolveContext
    )
    expect(response.status).toBe(422)
    expect(mocks.resolve).not.toHaveBeenCalled()
  })

  it('maps service errors on resolve to HTTP statuses', async () => {
    mocks.resolve.mockResolvedValue({
      data: null,
      error: { code: 'projects/plan-feedback-not-found', message: 'Not found' },
    })
    const response = await POSTResolve(
      request(
        'http://localhost/api/projects/prj_1/plans/plan_1/feedback/fb_1/resolve',
        'POST',
        { revisionId: 'wrv_2' }
      ),
      resolveContext
    )
    expect(response.status).toBe(404)
  })
})
