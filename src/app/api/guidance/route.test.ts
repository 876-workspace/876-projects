import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireApiAccess: vi.fn(),
  list: vi.fn(),
  assignProjects: vi.fn(),
  assignRepositories: vi.fn(),
  patchApplicability: vi.fn(),
  promote: vi.fn(),
  guidance: {} as Record<string, unknown>,
}))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.requireApiAccess,
}))

vi.mock('@/lib/clients/projects', () => {
  mocks.guidance = {
    assignProjects: mocks.assignProjects,
    assignRepositories: mocks.assignRepositories,
    patchApplicability: mocks.patchApplicability,
    promote: mocks.promote,
  }
  return {
    projects: {
      guidanceAdmin: {
        list: mocks.list,
      },
      guidance: mocks.guidance,
    },
  }
})

const { GET: listGuidance } = await import('./route.js')
const { PATCH: patchApplicability } = await import(
  './[guidanceId]/applicability/route.js'
)
const { POST: promoteGuidance } = await import('./[guidanceId]/promote/route.js')
const { POST: proposeUpstream } = await import(
  './[guidanceId]/propose-upstream/route.js'
)

function jsonRequest(url: string, method: string, body?: unknown) {
  return new NextRequest(`http://localhost${url}`, {
    method,
    headers:
      body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

function params(guidanceId: string) {
  return { params: Promise.resolve({ guidanceId }) }
}

beforeEach(() => {
  vi.clearAllMocks()
  delete mocks.guidance.proposeUpstream
  mocks.requireApiAccess.mockResolvedValue({
    response: null,
    orgId: 'org_1',
    userId: 'usr_1',
  })
})

describe('/api/guidance routes', () => {
  it('GET /api/guidance lists org guidance with settings.view', async () => {
    mocks.list.mockResolvedValue({
      data: [{ id: 'g_1', slug: 'clean-ts' }],
      error: null,
    })

    const res = await listGuidance()
    expect(res.status).toBe(200)
    expect(mocks.requireApiAccess).toHaveBeenCalledWith({
      module: 'projects',
      permission: 'settings.view',
    })
    expect(mocks.list).toHaveBeenCalledWith('org_1')
    expect(await res.json()).toEqual({
      data: [{ id: 'g_1', slug: 'clean-ts' }],
      error: null,
    })
  })

  it('PATCH /api/guidance/[id]/applicability calls assignProjects when only projects change', async () => {
    mocks.assignProjects.mockResolvedValue({
      data: { drift: true, revision: null },
      error: null,
    })

    const res = await patchApplicability(
      jsonRequest('/api/guidance/g_1/applicability', 'PATCH', {
        projects: ['prj_1', 'prj_2'],
      }),
      params('g_1')
    )

    expect(res.status).toBe(200)
    expect(mocks.assignProjects).toHaveBeenCalledWith('org_1', 'g_1', [
      'prj_1',
      'prj_2',
    ])
    expect(mocks.patchApplicability).not.toHaveBeenCalled()
  })

  it('PATCH /api/guidance/[id]/applicability calls assignRepositories when only repositories change', async () => {
    mocks.assignRepositories.mockResolvedValue({
      data: { drift: true, revision: null },
      error: null,
    })

    const res = await patchApplicability(
      jsonRequest('/api/guidance/g_1/applicability', 'PATCH', {
        repositories: ['repo_1'],
      }),
      params('g_1')
    )

    expect(res.status).toBe(200)
    expect(mocks.assignRepositories).toHaveBeenCalledWith('org_1', 'g_1', [
      'repo_1',
    ])
  })

  it('PATCH /api/guidance/[id]/applicability calls patchApplicability when projects and repositories are provided', async () => {
    mocks.patchApplicability.mockResolvedValue({
      data: { drift: true, revision: null },
      error: null,
    })

    const res = await patchApplicability(
      jsonRequest('/api/guidance/g_1/applicability', 'PATCH', {
        projects: ['prj_1'],
        repositories: ['repo_1'],
      }),
      params('g_1')
    )

    expect(res.status).toBe(200)
    expect(mocks.patchApplicability).toHaveBeenCalledWith('org_1', 'g_1', {
      projects: ['prj_1'],
      repositories: ['repo_1'],
    })
  })

  it('PATCH /api/guidance/[id]/applicability rejects empty payloads with 422', async () => {
    const res = await patchApplicability(
      jsonRequest('/api/guidance/g_1/applicability', 'PATCH', {}),
      params('g_1')
    )

    expect(res.status).toBe(422)
    expect(mocks.patchApplicability).not.toHaveBeenCalled()
  })

  it('POST /api/guidance/[id]/promote returns 201 on promote and 409 on slug conflict', async () => {
    mocks.promote.mockResolvedValueOnce({
      data: { artifact: { id: 'g_org' }, revision: { id: 'rev_1' } },
      error: null,
    })

    const okRes = await promoteGuidance(
      jsonRequest('/api/guidance/g_1/promote', 'POST'),
      params('g_1')
    )
    expect(okRes.status).toBe(201)
    expect(mocks.promote).toHaveBeenCalledWith('org_1', 'g_1')

    mocks.promote.mockResolvedValueOnce({
      data: null,
      error: {
        code: 'projects/guidance-slug-taken',
        message: 'A shared rule with slug "clean-ts" already exists.',
      },
    })
    const conflictRes = await promoteGuidance(
      jsonRequest('/api/guidance/g_1/promote', 'POST'),
      params('g_1')
    )
    expect(conflictRes.status).toBe(409)
  })

  it('POST /api/guidance/[id]/propose-upstream returns 501 before Phase 15 SDK helper and 201 when available', async () => {
    const pendingRes = await proposeUpstream(
      jsonRequest('/api/guidance/g_1/propose-upstream', 'POST', {
        repositoryId: 'repo_1',
        bodyMarkdown: '# Updated',
      }),
      params('g_1')
    )
    expect(pendingRes.status).toBe(501)

    const proposeFn = vi.fn().mockResolvedValue({
      data: { revisionNumber: 4 },
      error: null,
    })
    mocks.guidance.proposeUpstream = proposeFn

    const okRes = await proposeUpstream(
      jsonRequest('/api/guidance/g_1/propose-upstream', 'POST', {
        repositoryId: 'repo_1',
        bodyMarkdown: '# Updated',
      }),
      params('g_1')
    )
    expect(okRes.status).toBe(201)
    expect(proposeFn).toHaveBeenCalledWith('org_1', 'g_1', {
      repositoryId: 'repo_1',
      bodyMarkdown: '# Updated',
    })
  })
})
