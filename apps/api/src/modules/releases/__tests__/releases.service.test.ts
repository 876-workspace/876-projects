import { beforeEach, describe, expect, it, vi } from 'vitest'

const { prismaMock, tenantsMock, projectsMock } = vi.hoisted(() => ({
  prismaMock: {
    release: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    issue: {
      findMany: vi.fn(),
      updateMany: vi.fn(),
    },
    workItemDevelopmentLink: {
      findMany: vi.fn(),
    },
    activityEvent: {
      createMany: vi.fn(),
    },
    $transaction: vi.fn(),
  },
  tenantsMock: {
    resolveTenant: vi.fn(),
  },
  projectsMock: {
    resolveProject: vi.fn(),
  },
}))

vi.mock('../../../db/index.js', () => ({
  prisma: prismaMock,
}))

vi.mock('../../tenants/index.js', () => tenantsMock)
vi.mock('../../projects/index.js', () => projectsMock)

import * as releasesService from '../releases.service.js'

const ACTOR = { type: 'user' as const, id: 'usr_1' }
const TENANT = { id: 'ten_1', organizationId: 'org_1' }
const PROJECT = { id: 'prj_1', tenantId: 'ten_1', key: 'PRJ', name: 'Project 1' }

/** Applies the `kind` filter and `take` the way the database would. */
function useLinkRows(rows: Array<{ kind: string }>) {
  prismaMock.workItemDevelopmentLink.findMany.mockImplementation(
    async (args: { where: { kind?: { in: string[] } }; take?: number }) =>
      rows
        .filter((row) => !args.where.kind || args.where.kind.in.includes(row.kind))
        .slice(0, args.take)
  )
}

function makeReleaseRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'rel_1',
    tenantId: 'ten_1',
    projectId: 'prj_1',
    name: 'v1.0.0',
    description: 'Initial release',
    status: 'planned',
    startDate: 1700000000n,
    releaseDate: 1700086400n,
    releasedAt: null,
    createdAt: 1700000000n,
    updatedAt: 1700000000n,
    ...overrides,
  }
}

describe('releases.service', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    tenantsMock.resolveTenant.mockResolvedValue(TENANT)
    projectsMock.resolveProject.mockResolvedValue(PROJECT)
    prismaMock.$transaction.mockImplementation(
      async (cb: (tx: typeof prismaMock) => Promise<unknown>) => cb(prismaMock)
    )
  })

  it('creates a release and serializes timestamps', async () => {
    prismaMock.release.findFirst.mockResolvedValueOnce(null)
    prismaMock.release.create.mockResolvedValueOnce(makeReleaseRow())

    const res = await releasesService.create(
      'org_1',
      'prj_1',
      {
        name: 'v1.0.0',
        description: 'Initial release',
        status: 'planned',
        startDate: 1700000000,
        releaseDate: 1700086400,
      },
      ACTOR
    )

    expect(res.error).toBeNull()
    expect(res.data).toMatchObject({
      object: 'projects.release',
      id: 'rel_1',
      projectId: 'prj_1',
      name: 'v1.0.0',
      status: 'planned',
      startDate: 1700000000,
      releaseDate: 1700086400,
    })
    expect(prismaMock.activityEvent.createMany).toHaveBeenCalledTimes(1)
  })

  it('rejects duplicate release name within the same project', async () => {
    prismaMock.release.findFirst.mockResolvedValueOnce(makeReleaseRow())

    const res = await releasesService.create(
      'org_1',
      'prj_1',
      { name: 'v1.0.0' },
      ACTOR
    )

    expect(res.data).toBeNull()
    expect(res.error?.code).toBe('projects/release-name-taken')
    expect(prismaMock.release.create).not.toHaveBeenCalled()
  })

  it('updates release status to released and sets releasedAt when not already set', async () => {
    prismaMock.release.findFirst.mockResolvedValueOnce(makeReleaseRow())
    prismaMock.release.update.mockResolvedValueOnce(
      makeReleaseRow({ status: 'released', releasedAt: 1700090000n })
    )

    const res = await releasesService.update(
      'org_1',
      'prj_1',
      'rel_1',
      { status: 'released' },
      ACTOR
    )

    expect(res.error).toBeNull()
    expect(res.data?.status).toBe('released')
    expect(res.data?.releasedAt).toBe(1700090000)
    expect(prismaMock.release.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'released',
          releasedAt: expect.any(BigInt),
        }),
      })
    )
  })

  it('clears issue.releaseId when deleting a release', async () => {
    prismaMock.release.findFirst.mockResolvedValueOnce(makeReleaseRow())
    prismaMock.issue.updateMany.mockResolvedValueOnce({ count: 2 })
    prismaMock.release.delete.mockResolvedValueOnce(makeReleaseRow())

    const res = await releasesService.remove('org_1', 'prj_1', 'rel_1', ACTOR)

    expect(res.error).toBeNull()
    expect(prismaMock.issue.updateMany).toHaveBeenCalledWith({
      where: { tenantId: 'ten_1', projectId: 'prj_1', releaseId: 'rel_1' },
      data: { releaseId: null, updatedAt: expect.any(BigInt) },
    })
    expect(prismaMock.release.delete).toHaveBeenCalledWith({
      where: { id: 'rel_1' },
    })
  })

  it('returns JSON-safe issues, pullRequests, and deployments in getReleasePage', async () => {
    prismaMock.release.findFirst.mockResolvedValueOnce(makeReleaseRow())
    prismaMock.issue.findMany.mockResolvedValueOnce([
      {
        id: 'iss_1',
        identifier: 'PRJ-1',
        title: 'Ship release page',
        status: 'in_progress',
        priority: 'high',
        assigneeUserId: 'usr_1',
        updatedAt: 1700000123n,
      },
    ])
    const linkRows = [
      {
        id: 'dl_pr',
        tenantId: 'ten_1',
        workItemId: 'iss_1',
        kind: 'pull-request',
        url: 'https://github.com/acme/web/pull/42',
        label: 'acme/web#42',
        externalId: '42',
        state: 'merged',
        runId: null,
        executionId: null,
        repositoryId: 'repo_1',
        codePullRequestId: 'cpr_1',
        tier: 'closing',
        referenceSource: 'pr_body',
        metadata: { number: 42 },
        createdAt: 1700000100n,
        updatedAt: 1700000200n,
      },
      {
        id: 'dl_dep',
        tenantId: 'ten_1',
        workItemId: 'iss_1',
        kind: 'deployment',
        url: 'https://preview.vercel.app',
        label: 'production',
        externalId: 'repo_1:production',
        state: 'success',
        runId: null,
        executionId: null,
        repositoryId: 'repo_1',
        codePullRequestId: 'cpr_1',
        tier: null,
        referenceSource: 'github-deployment',
        metadata: {
          environment: 'production',
          status: 'success',
          url: 'https://preview.vercel.app',
        },
        createdAt: 1700000300n,
        updatedAt: 1700000400n,
      },
    ]
    useLinkRows(linkRows)

    const res = await releasesService.getReleasePage('org_1', 'prj_1', 'rel_1')

    expect(res.error).toBeNull()
    expect(res.data?.issues).toEqual([
      {
        id: 'iss_1',
        identifier: 'PRJ-1',
        title: 'Ship release page',
        status: 'in_progress',
        priority: 'high',
        assigneeUserId: 'usr_1',
        updatedAt: 1700000123,
      },
    ])
    expect(res.data?.pullRequests).toHaveLength(1)
    expect(res.data?.pullRequests[0]?.id).toBe('dl_pr')
    expect(res.data?.deployments).toHaveLength(1)
    expect(res.data?.deployments[0]?.id).toBe('dl_dep')
    expect(() => JSON.stringify(res.data)).not.toThrow()
  })

  it('keeps pull requests when deployments fill the link limit', async () => {
    prismaMock.release.findFirst.mockResolvedValueOnce(makeReleaseRow())
    prismaMock.issue.findMany.mockResolvedValueOnce([
      { id: 'iss_1', identifier: 'PRJ-1', title: 't', status: 'todo', priority: 'none', assigneeUserId: null, updatedAt: 1700000123n },
    ])
    const row = (id: string, kind: string, updatedAt: bigint) => ({
      id, tenantId: 'ten_1', workItemId: 'iss_1', kind,
      url: `https://example.com/${id}`, label: id, externalId: id, state: 'open',
      runId: null, executionId: null, repositoryId: 'repo_1', codePullRequestId: null,
      tier: null, referenceSource: null, metadata: {}, createdAt: 1n, updatedAt,
    })
    // 150 newer deployments would fill a single shared take of 100.
    useLinkRows([
      ...Array.from({ length: 150 }, (_, i) => row(`dep_${i}`, 'deployment', 2000n - BigInt(i))),
      row('pr_old', 'pull-request', 10n),
    ])

    const res = await releasesService.getReleasePage('org_1', 'prj_1', 'rel_1')

    expect(res.data?.pullRequests.map((l) => l.id)).toEqual(['pr_old'])
    expect(res.data?.deployments).toHaveLength(100)
  })

  it('enforces tenant and project boundaries', async () => {
    projectsMock.resolveProject.mockResolvedValueOnce(null)

    const res = await releasesService.retrieve('org_1', 'other_prj', 'rel_1')

    expect(res.data).toBeNull()
    expect(res.error?.code).toBe('projects/project-not-found')
  })
})
