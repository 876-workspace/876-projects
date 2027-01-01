import { beforeEach, describe, expect, it, vi } from 'vitest'

const { prismaMock, tenantsMock, projectsMock, preferencesMock } = vi.hoisted(
  () => ({
  prismaMock: {
    release: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    releaseUnit: { findFirst: vi.fn() },
    softwareEntity: { findFirst: vi.fn() },
    changeEntry: { findMany: vi.fn(), updateMany: vi.fn() },
    deployment: { findMany: vi.fn() },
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
    verification: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    $transaction: vi.fn(),
  },
  tenantsMock: {
    resolveTenant: vi.fn(),
  },
  projectsMock: {
    resolveProject: vi.fn(),
  },
  preferencesMock: {
    resolveForProject: vi.fn(),
  },
  })
)

vi.mock('../../../db/index.js', () => ({
  prisma: prismaMock,
}))

vi.mock('../../tenants/index.js', () => tenantsMock)
vi.mock('../../projects/index.js', () => projectsMock)
vi.mock('../../preferences/index.js', () => preferencesMock)
vi.mock('../release-readiness.js', () => ({
  readiness: vi.fn(async () => ({
    data: { state: 'ready', items: [] },
    error: null,
  })),
  blockingLabels: () => [],
}))
vi.mock('../release-adoption.js', () => ({ onReleased: vi.fn(async () => ({})) }))
vi.mock('../../delivery/index.js', () => ({
  updateDecisionReferences: vi.fn(async () => ({ data: null, error: null })),
}))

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
    releaseUnitId: 'relu_1',
    name: 'Invoice 0.1.0',
    description: 'Initial release',
    version: '0.1.0',
    channel: 'stable',
    status: 'draft',
    commitSha: null,
    tag: null,
    buildNumber: null,
    artifact: null,
    billOfMaterials: null,
    standardsSnapshot: null,
    notes: null,
    approvedByUserId: null,
    approvedAt: null,
    publishedAt: null,
    revision: 1,
    startDate: 1700000000n,
    releaseDate: 1700086400n,
    releasedAt: null,
    createdAt: 1700000000n,
    updatedAt: 1700000000n,
    ...overrides,
  }
}

const UNIT = {
  id: 'relu_1',
  tenantId: 'ten_1',
  projectId: 'prj_1',
  softwareEntityId: 'swent_1',
  packageName: null,
  repositoryId: 'repo_1',
  sourcePath: null,
  distribution: 'none',
  tagPrefix: 'invoice',
  releasePolicy: 'manual',
  deployConfig: null,
  notesTemplate: null,
  createdAt: 1n,
  updatedAt: 1n,
}

function useUnitRows() {
  prismaMock.changeEntry.findMany.mockResolvedValue([])
  prismaMock.deployment.findMany.mockResolvedValue([])
}

describe('releases.service', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    tenantsMock.resolveTenant.mockResolvedValue(TENANT)
    projectsMock.resolveProject.mockResolvedValue(PROJECT)
    preferencesMock.resolveForProject.mockResolvedValue({
      data: [],
      error: null,
    })
    prismaMock.$transaction.mockImplementation(
      async (cb: (tx: typeof prismaMock) => Promise<unknown>) => cb(prismaMock)
    )
  })

  it('creates a draft release for a unit and serializes timestamps', async () => {
    prismaMock.releaseUnit.findFirst.mockResolvedValueOnce(UNIT)
    prismaMock.release.findFirst.mockResolvedValueOnce(null)
    prismaMock.softwareEntity.findFirst.mockResolvedValueOnce({ name: 'Invoice' })
    prismaMock.release.create.mockResolvedValueOnce(makeReleaseRow())

    const res = await releasesService.create(
      'org_1',
      'prj_1',
      { unit: 'invoice', version: '0.1.0', startDate: 1700000000 },
      ACTOR
    )

    expect(res.error).toBeNull()
    expect(res.data).toMatchObject({
      object: 'projects.release',
      id: 'rel_1',
      version: '0.1.0',
      status: 'draft',
      revision: 1,
      startDate: 1700000000,
    })
    expect(prismaMock.release.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: 'Invoice 0.1.0',
          status: 'draft',
          releaseUnitId: 'relu_1',
        }),
      })
    )
    expect(prismaMock.activityEvent.createMany).toHaveBeenCalledTimes(1)
  })

  it('rejects a version that is not 0.x.y', async () => {
    prismaMock.releaseUnit.findFirst.mockResolvedValue(UNIT)
    for (const version of ['1.0.0', 'v0.1.0', '0.1', '0.1.0-rc.1', '0.01.0']) {
      const res = await releasesService.create(
        'org_1',
        'prj_1',
        { unit: 'invoice', version },
        ACTOR
      )
      expect(res.error?.code).toBe('projects/release-version-invalid')
    }
    expect(prismaMock.release.create).not.toHaveBeenCalled()
  })

  it('rejects a duplicate version within the same unit', async () => {
    prismaMock.releaseUnit.findFirst.mockResolvedValueOnce(UNIT)
    prismaMock.release.findFirst.mockResolvedValueOnce(makeReleaseRow())

    const res = await releasesService.create(
      'org_1',
      'prj_1',
      { unit: 'invoice', version: '0.1.0' },
      ACTOR
    )

    expect(res.error?.code).toBe('projects/release-version-taken')
    expect(res.error?.message).toContain('Version 0.1.0 of invoice already exists')
    expect(prismaMock.release.create).not.toHaveBeenCalled()
  })

  it('reports an unknown unit', async () => {
    prismaMock.releaseUnit.findFirst.mockResolvedValueOnce(null)
    const res = await releasesService.create(
      'org_1',
      'prj_1',
      { unit: 'nope', version: '0.1.0' },
      ACTOR
    )
    expect(res.error?.code).toBe('projects/release-unit-not-found')
  })

  describe('prepare', () => {
    function history(rows: Array<{ version: string; status: string }>) {
      prismaMock.release.findMany.mockResolvedValueOnce(
        rows.map((row, i) => ({ id: `rel_${i}`, ...row }))
      )
    }

    it('proposes 0.1.0 for the first release ever and links unreleased entries', async () => {
      prismaMock.releaseUnit.findFirst.mockResolvedValueOnce(UNIT)
      history([])
      prismaMock.changeEntry.findMany.mockResolvedValueOnce([
        { id: 'chg_1', bump: 'patch', breaking: false },
      ])
      prismaMock.softwareEntity.findFirst.mockResolvedValueOnce({ name: 'Invoice' })
      prismaMock.release.create.mockResolvedValueOnce(makeReleaseRow())

      const res = await releasesService.prepare(
        'org_1',
        'prj_1',
        { unit: 'invoice' },
        ACTOR
      )

      expect(res.error).toBeNull()
      expect(prismaMock.release.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ version: '0.1.0', status: 'draft' }),
        })
      )
      expect(prismaMock.changeEntry.updateMany).toHaveBeenCalledWith({
        where: { tenantId: 'ten_1', id: { in: ['chg_1'] }, releaseId: null },
        data: { releaseId: expect.any(String) },
      })
    })

    it('bumps the minor when an unreleased entry is breaking', async () => {
      prismaMock.releaseUnit.findFirst.mockResolvedValueOnce(UNIT)
      history([{ version: '0.2.3', status: 'released' }])
      prismaMock.changeEntry.findMany.mockResolvedValueOnce([
        { id: 'chg_1', bump: 'patch', breaking: true },
      ])
      prismaMock.softwareEntity.findFirst.mockResolvedValueOnce(null)
      prismaMock.release.create.mockResolvedValueOnce(makeReleaseRow())

      await releasesService.prepare('org_1', 'prj_1', { unit: 'invoice' }, ACTOR)

      expect(prismaMock.release.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            version: '0.3.0',
            name: 'invoice 0.3.0',
          }),
        })
      )
    })
  })

  describe('update', () => {
    const publishable = {
      status: 'candidate',
      commitSha: 'abcdef1234',
      tag: 'invoice@0.1.0',
    }

    function loadRelease(overrides: Record<string, unknown> = {}) {
      prismaMock.release.findFirst.mockResolvedValueOnce(
        makeReleaseRow(overrides)
      )
      prismaMock.releaseUnit.findFirst.mockResolvedValueOnce(UNIT)
    }

    it('moves a draft to candidate and bumps the revision', async () => {
      loadRelease()
      prismaMock.release.updateMany.mockResolvedValueOnce({ count: 1 })
      prismaMock.release.findFirst.mockResolvedValueOnce(
        makeReleaseRow({ status: 'candidate', revision: 2 })
      )

      const res = await releasesService.update(
        'org_1',
        'prj_1',
        'rel_1',
        { expectedRevision: 1, status: 'candidate' },
        ACTOR
      )

      expect(res.error).toBeNull()
      expect(res.data).toMatchObject({ status: 'candidate', revision: 2 })
      expect(prismaMock.release.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'rel_1',
          tenantId: 'ten_1',
          projectId: 'prj_1',
          revision: 1,
        },
        data: expect.objectContaining({
          status: 'candidate',
          revision: { increment: 1 },
        }),
      })
      expect(prismaMock.activityEvent.createMany).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            eventType: 'release.status_changed',
            actorId: 'usr_1',
            metadata: expect.objectContaining({ from: 'draft', to: 'candidate' }),
          }),
        ],
      })
    })

    it('reports a stale revision before writing', async () => {
      loadRelease({ revision: 3 })
      const res = await releasesService.update(
        'org_1',
        'prj_1',
        'rel_1',
        { expectedRevision: 1, name: 'x' },
        ACTOR
      )
      expect(res.error?.code).toBe('projects/release-revision-conflict')
      expect(prismaMock.release.updateMany).not.toHaveBeenCalled()
    })

    it('reports a lost compare-and-set as a revision conflict', async () => {
      loadRelease()
      prismaMock.release.updateMany.mockResolvedValueOnce({ count: 0 })
      const res = await releasesService.update(
        'org_1',
        'prj_1',
        'rel_1',
        { expectedRevision: 1, name: 'x' },
        ACTOR
      )
      expect(res.error?.code).toBe('projects/release-revision-conflict')
    })

    it('requires a candidate before releasing', async () => {
      loadRelease()
      const res = await releasesService.update(
        'org_1',
        'prj_1',
        'rel_1',
        { expectedRevision: 1, status: 'released', commitSha: 'abcdef1234', tag: 't' },
        ACTOR
      )
      expect(res.error?.code).toBe('projects/release-not-candidate')
      expect(res.error?.message).toBe(
        'Release invoice 0.1.0 is draft. Only a candidate can be published.'
      )
    })

    it('requires a commit and tag to release', async () => {
      loadRelease({ status: 'candidate' })
      const res = await releasesService.update(
        'org_1',
        'prj_1',
        'rel_1',
        { expectedRevision: 1, status: 'released' },
        ACTOR
      )
      expect(res.error?.code).toBe('projects/release-publish-incomplete')
      expect(res.error?.message).toContain('commitSha and tag')
    })

    it('releases a candidate and stamps publishedAt', async () => {
      loadRelease(publishable)
      prismaMock.release.updateMany.mockResolvedValueOnce({ count: 1 })
      prismaMock.release.findFirst.mockResolvedValueOnce(
        makeReleaseRow({ ...publishable, status: 'released', publishedAt: 1700090000n, revision: 2 })
      )

      const res = await releasesService.update(
        'org_1',
        'prj_1',
        'rel_1',
        { expectedRevision: 1, status: 'released' },
        ACTOR
      )

      expect(res.error).toBeNull()
      expect(res.data).toMatchObject({ status: 'released', publishedAt: 1700090000 })
      expect(prismaMock.release.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'released',
            publishedAt: expect.any(BigInt),
            releasedAt: expect.any(BigInt),
          }),
        })
      )
    })

    it('blocks releasing when the organization requires a clean standards check', async () => {
      loadRelease(publishable)
      preferencesMock.resolveForProject.mockResolvedValueOnce({
        data: [{ key: 'releases.requireStandardsCheck', value: true }],
        error: null,
      })
      prismaMock.verification.findFirst.mockResolvedValueOnce(null)
      const res = await releasesService.update(
        'org_1',
        'prj_1',
        'rel_1',
        { expectedRevision: 1, status: 'released' },
        ACTOR
      )
      expect(res.error?.code).toBe('projects/release-standards-check-required')
      expect(prismaMock.release.updateMany).not.toHaveBeenCalled()
    })

    it('blocks releasing when the latest standards-check Verification has findings', async () => {
      loadRelease(publishable)
      preferencesMock.resolveForProject.mockResolvedValueOnce({
        data: [{ key: 'releases.requireStandardsCheck', value: true }],
        error: null,
      })
      prismaMock.verification.findFirst.mockResolvedValueOnce({
        id: 'ver_1',
        status: 'failed',
        verifiedAt: 1700000000n,
        createdAt: 1700000000n,
      })
      const res = await releasesService.update(
        'org_1',
        'prj_1',
        'rel_1',
        { expectedRevision: 1, status: 'released' },
        ACTOR
      )
      expect(res.error?.code).toBe('projects/release-standards-check-required')
      expect(prismaMock.release.updateMany).not.toHaveBeenCalled()
    })

    it('allows releasing when the latest standards-check Verification passed', async () => {
      loadRelease(publishable)
      preferencesMock.resolveForProject.mockResolvedValueOnce({
        data: [{ key: 'releases.requireStandardsCheck', value: true }],
        error: null,
      })
      prismaMock.verification.findFirst.mockResolvedValueOnce({
        id: 'ver_2',
        status: 'passed',
        verifiedAt: 1700000001n,
        createdAt: 1700000001n,
      })
      prismaMock.release.updateMany.mockResolvedValueOnce({ count: 1 })
      prismaMock.release.findFirst.mockResolvedValueOnce(
        makeReleaseRow({ status: 'released', revision: 2 })
      )
      const res = await releasesService.update(
        'org_1',
        'prj_1',
        'rel_1',
        { expectedRevision: 1, status: 'released' },
        ACTOR
      )
      expect(res.error).toBeNull()
      expect(res.data?.status).toBe('released')
    })

    it('rejects every change to a released release except withdrawing it', async () => {
      for (const body of [
        { expectedRevision: 2, name: 'Renamed' },
        { expectedRevision: 2, status: 'candidate' as const },
        { expectedRevision: 2, status: 'withdrawn' as const, name: 'Renamed' },
        { expectedRevision: 2, notes: { internal: 'x' } },
      ]) {
        loadRelease({ ...publishable, status: 'released', revision: 2 })
        const res = await releasesService.update(
          'org_1',
          'prj_1',
          'rel_1',
          body,
          ACTOR
        )
        expect(res.error?.code).toBe('projects/release-immutable')
      }
      expect(prismaMock.release.updateMany).not.toHaveBeenCalled()
    })

    it('lets a released release be withdrawn', async () => {
      loadRelease({ ...publishable, status: 'released', revision: 2 })
      prismaMock.release.updateMany.mockResolvedValueOnce({ count: 1 })
      prismaMock.release.findFirst.mockResolvedValueOnce(
        makeReleaseRow({ status: 'withdrawn', revision: 3 })
      )
      const res = await releasesService.update(
        'org_1',
        'prj_1',
        'rel_1',
        { expectedRevision: 2, status: 'withdrawn' },
        ACTOR
      )
      expect(res.error).toBeNull()
      expect(res.data?.status).toBe('withdrawn')
    })

    it('rejects moves out of withdrawn and back to draft', async () => {
      loadRelease({ status: 'withdrawn' })
      const res = await releasesService.update(
        'org_1',
        'prj_1',
        'rel_1',
        { expectedRevision: 1, status: 'draft' },
        ACTOR
      )
      expect(res.error?.code).toBe('projects/release-transition-invalid')
    })

    it('refuses to change the version into a taken or invalid one', async () => {
      loadRelease()
      const invalid = await releasesService.update(
        'org_1',
        'prj_1',
        'rel_1',
        { expectedRevision: 1, version: '1.0.0' },
        ACTOR
      )
      expect(invalid.error?.code).toBe('projects/release-version-invalid')

      loadRelease()
      prismaMock.release.findFirst.mockResolvedValueOnce(
        makeReleaseRow({ id: 'rel_2', version: '0.2.0' })
      )
      const taken = await releasesService.update(
        'org_1',
        'prj_1',
        'rel_1',
        { expectedRevision: 1, version: '0.2.0' },
        ACTOR
      )
      expect(taken.error?.code).toBe('projects/release-version-taken')
    })
  })

  describe('remove', () => {
    it('clears issue.releaseId when deleting a draft release', async () => {
      prismaMock.release.findFirst.mockResolvedValueOnce(makeReleaseRow())
      prismaMock.release.deleteMany.mockResolvedValueOnce({ count: 1 })
      prismaMock.issue.updateMany.mockResolvedValueOnce({ count: 2 })

      const res = await releasesService.remove(
        'org_1',
        'prj_1',
        'rel_1',
        1,
        ACTOR
      )

      expect(res.error).toBeNull()
      expect(prismaMock.issue.updateMany).toHaveBeenCalledWith({
        where: { tenantId: 'ten_1', projectId: 'prj_1', releaseId: 'rel_1' },
        data: { releaseId: null, updatedAt: expect.any(BigInt) },
      })
      expect(prismaMock.release.deleteMany).toHaveBeenCalledWith({
        where: { id: 'rel_1', tenantId: 'ten_1', projectId: 'prj_1', revision: 1 },
      })
    })

    it('never deletes a released release', async () => {
      prismaMock.release.findFirst.mockResolvedValueOnce(
        makeReleaseRow({ status: 'released' })
      )
      prismaMock.releaseUnit.findFirst.mockResolvedValueOnce(UNIT)
      const res = await releasesService.remove('org_1', 'prj_1', 'rel_1', 1, ACTOR)
      expect(res.error?.code).toBe('projects/release-immutable')
      expect(prismaMock.release.deleteMany).not.toHaveBeenCalled()
    })
  })

  it('returns JSON-safe issues, pullRequests, and deployments in getReleasePage', async () => {
    prismaMock.release.findFirst.mockResolvedValueOnce(makeReleaseRow())
    prismaMock.issue.findMany
      .mockResolvedValueOnce([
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
      .mockResolvedValueOnce([
        {
          id: 'iss_2',
          projectId: 'prj_1',
          identifier: 'PRJ-2',
          title: 'Regression bug',
          typeKey: 'bug',
          status: 'todo',
          priority: 'high',
          assigneeUserId: null,
          updatedAt: 1700000200n,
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

    useUnitRows()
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
    expect(res.data?.regressions).toEqual([
      {
        id: 'iss_2',
        projectId: 'prj_1',
        identifier: 'PRJ-2',
        title: 'Regression bug',
        typeKey: 'bug',
        status: 'todo',
        priority: 'high',
        assigneeUserId: null,
        updatedAt: 1700000200,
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
    prismaMock.issue.findMany
      .mockResolvedValueOnce([
        { id: 'iss_1', identifier: 'PRJ-1', title: 't', status: 'todo', priority: 'none', assigneeUserId: null, updatedAt: 1700000123n },
      ])
      .mockResolvedValueOnce([])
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

    useUnitRows()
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
