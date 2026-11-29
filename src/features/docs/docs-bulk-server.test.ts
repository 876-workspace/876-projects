import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DocsNavPage } from '@876/projects/contracts'

const mocks = vi.hoisted(() => ({
  sdkPages: vi.fn(),
  resolveMembership: vi.fn(),
  headersFor: vi.fn(),
  sendClientRequest: vi.fn(),
  requireApiAccess: vi.fn(),
  getAuthSession: vi.fn(),
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: { docs: { pages: mocks.sdkPages } },
}))
vi.mock('@/lib/teams/actor', () => ({
  resolveTeamActorMembershipId: mocks.resolveMembership,
}))
vi.mock('@/lib/clients/credential', () => ({
  getServiceCredential: () => ({ headersFor: mocks.headersFor }),
}))
vi.mock('@/lib/configuration', () => ({
  projectsApiUrl: () => 'https://projects.example.test',
}))
vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.requireApiAccess,
}))
vi.mock('@/lib/auth/session', () => ({
  getAuthSession: mocks.getAuthSession,
  isSignedSession: (session: { user: unknown }) => session.user !== null,
}))
vi.mock('@876/projects/shared/core/client/index', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('@876/projects/shared/core/client/index')
    >()
  return {
    ...actual,
    sendClientRequest: mocks.sendClientRequest,
  }
})

const { listMaintainerDocsPages, runBulkDocsPageAction } = await import(
  './docs-bulk-server.js'
)

const samplePage: DocsNavPage = {
  id: 'pg_1',
  key: 'guides/intro',
  title: 'Introduction',
  summary: null,
  mode: 'overview',
  lifecycle: 'active',
  entityId: null,
  parentPageId: null,
  navigationOrder: 0,
  archivedAt: '2026-11-18T12:00:00.000Z',
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.sdkPages.mockResolvedValue({ data: [samplePage], error: null })
  mocks.resolveMembership.mockResolvedValue('mem_1')
  mocks.headersFor.mockResolvedValue({
    data: { authorization: 'Bearer svc_token' },
    error: null,
  })
  mocks.sendClientRequest.mockResolvedValue({
    networkError: false,
    ok: true,
    status: 200,
    payload: { data: [samplePage], error: null },
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('listMaintainerDocsPages', () => {
  it('uses projects.docs.pages when includeArchived is false', async () => {
    const result = await listMaintainerDocsPages({
      orgId: 'org_1',
      projectId: 'prj_1',
      userId: 'usr_1',
      includeArchived: false,
    })

    expect(result).toEqual({ data: [samplePage], error: null })
    expect(mocks.sdkPages).toHaveBeenCalledWith('org_1', 'prj_1', {
      signal: undefined,
    })
    expect(mocks.sendClientRequest).not.toHaveBeenCalled()
  })

  it('sends includeArchived=true with service credential and x-actor-membership-id', async () => {
    const result = await listMaintainerDocsPages({
      orgId: 'org_1',
      projectId: 'prj_1',
      userId: 'usr_1',
      includeArchived: true,
    })

    expect(result).toEqual({ data: [samplePage], error: null })
    expect(mocks.resolveMembership).toHaveBeenCalledWith('org_1', 'usr_1')
    expect(mocks.sendClientRequest).toHaveBeenCalledWith(
      expect.objectContaining({ baseUrl: 'https://projects.example.test' }),
      expect.objectContaining({
        method: 'GET',
        path: '/v1/organizations/org_1/projects/prj_1/docs/pages',
        query: { includeArchived: true },
        headers: {
          authorization: 'Bearer svc_token',
          'x-actor-membership-id': 'mem_1',
        },
      })
    )
  })

  it('fails closed when organization membership cannot be resolved for includeArchived=true', async () => {
    mocks.resolveMembership.mockResolvedValueOnce(null)
    const result = await listMaintainerDocsPages({
      orgId: 'org_1',
      projectId: 'prj_1',
      userId: 'usr_1',
      includeArchived: true,
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/identity-unavailable')
    expect(mocks.sendClientRequest).not.toHaveBeenCalled()
  })
})

describe('runBulkDocsPageAction', () => {
  it('forwards archive using the signed-in person bearer token and retry: false', async () => {
    mocks.sendClientRequest.mockResolvedValueOnce({
      networkError: false,
      ok: true,
      status: 200,
      payload: {
        data: { updated: ['pg_1'], missing: ['pg_missing'] },
        error: null,
      },
    })

    const result = await runBulkDocsPageAction({
      orgId: 'org_1',
      projectId: 'prj_1',
      action: 'archive',
      pageIds: ['pg_1', 'pg_missing'],
      accessToken: 'person_tok_1',
    })

    expect(result).toEqual({
      data: { updated: ['pg_1'], missing: ['pg_missing'] },
      error: null,
    })
    expect(mocks.headersFor).not.toHaveBeenCalled()
    expect(mocks.sendClientRequest).toHaveBeenCalledWith(
      expect.objectContaining({ baseUrl: 'https://projects.example.test' }),
      expect.objectContaining({
        method: 'POST',
        path: '/v1/organizations/org_1/projects/prj_1/docs/pages/archive',
        body: { pageIds: ['pg_1', 'pg_missing'] },
        headers: { authorization: 'Bearer person_tok_1' },
        retry: false,
      })
    )
  })

  it('fails closed for delete without confirm: true', async () => {
    const result = await runBulkDocsPageAction({
      orgId: 'org_1',
      projectId: 'prj_1',
      action: 'delete',
      pageIds: ['pg_1'],
      accessToken: 'person_tok_1',
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(mocks.sendClientRequest).not.toHaveBeenCalled()
  })

  it('rejects batches exceeding 100 ids without calling upstream', async () => {
    const ids = Array.from({ length: 101 }, (_, i) => `pg_${i + 1}`)
    const result = await runBulkDocsPageAction({
      orgId: 'org_1',
      projectId: 'prj_1',
      action: 'restore',
      pageIds: ids,
      accessToken: 'person_tok_1',
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(mocks.sendClientRequest).not.toHaveBeenCalled()
  })
})
