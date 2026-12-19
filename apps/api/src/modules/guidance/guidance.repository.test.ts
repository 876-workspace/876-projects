import { beforeEach, describe, expect, it, vi } from 'vitest'
import { guidanceBodyDigest } from '@876/projects/guidance/digest'

const mocks = vi.hoisted(() => ({
  artifactFindMany: vi.fn(),
  artifactFindFirst: vi.fn(),
  artifactFindUnique: vi.fn(),
  artifactCreate: vi.fn(),
  revisionFindMany: vi.fn(),
  revisionFindFirst: vi.fn(),
  revisionCreate: vi.fn(),
  auditFindMany: vi.fn(),
  auditCreateMany: vi.fn(),
  repositoryFindFirst: vi.fn(),
  repositoryFindMany: vi.fn(),
  executionFindFirst: vi.fn(),
  projectFindFirst: vi.fn(),
  versionFindMany: vi.fn(),
}))

vi.mock('../../db/index.js', () => ({
  prisma: {
    guidanceArtifact: {
      findMany: mocks.artifactFindMany,
      findFirst: mocks.artifactFindFirst,
      findUnique: mocks.artifactFindUnique,
      create: mocks.artifactCreate,
    },
    guidanceRevision: {
      findMany: mocks.revisionFindMany,
      findFirst: mocks.revisionFindFirst,
      create: mocks.revisionCreate,
    },
    guidanceVersion: { findMany: mocks.versionFindMany },
    guidanceAudit: {
      findMany: mocks.auditFindMany,
      createMany: mocks.auditCreateMany,
    },
    repository: {
      findFirst: mocks.repositoryFindFirst,
      findMany: mocks.repositoryFindMany,
    },
    execution: {
      findFirst: mocks.executionFindFirst,
    },
    project: {
      findFirst: mocks.projectFindFirst,
    },
    $transaction: async <T>(
      fn: (tx: {
        guidanceArtifact: { create: typeof mocks.artifactCreate }
        guidanceRevision: { create: typeof mocks.revisionCreate }
        guidanceAudit: { createMany: typeof mocks.auditCreateMany }
      }) => Promise<T>
    ) =>
      fn({
        guidanceArtifact: { create: mocks.artifactCreate },
        guidanceRevision: { create: mocks.revisionCreate },
        guidanceAudit: { createMany: mocks.auditCreateMany },
      }),
  },
}))

const repository = await import('./guidance.repository.js')

const sampleApplicability = {
  workIntents: [],
  roles: [],
  executionPatterns: [],
  harnesses: [],
  modelDevelopers: [],
  modelFamilies: [],
  models: [],
  projects: ['prj_1'],
  repositories: [],
  recoveryOnly: false,
  paths: [],
  tools: [],
  errorCodes: [],
}

describe('guidance repository 14a helpers', () => {
  beforeEach(() => {
    for (const fn of Object.values(mocks)) fn.mockReset()
  })

  it('attaches D19 stats to published revisions and omits stats from unpublished drafts', async () => {
    const pubBody = 'line one\nline two'
    const draftBody = 'draft only'
    mocks.revisionFindMany.mockResolvedValueOnce([
      {
        id: 'gdrv_draft',
        guidanceId: 'gdnc_1',
        revision: 2,
        bodyMarkdown: draftBody,
        card: { summary: 'Draft', rules: [] },
        applicability: sampleApplicability,
        enforcement: 'recommended',
        checksum: guidanceBodyDigest(draftBody),
        source: 'console',
        changeSummary: 'Draft edit',
        createdByUserId: 'u1',
        createdAt: 200n,
      },
      {
        id: 'gdrv_pub',
        guidanceId: 'gdnc_1',
        revision: 1,
        bodyMarkdown: pubBody,
        card: { summary: 'Published', rules: [] },
        applicability: sampleApplicability,
        enforcement: 'recommended',
        checksum: guidanceBodyDigest(pubBody),
        source: 'console',
        changeSummary: 'Published rev',
        createdByUserId: 'u1',
        createdAt: 100n,
      },
    ])
    mocks.artifactFindUnique.mockResolvedValueOnce({
      stableRevisionId: 'gdrv_pub',
      canaryRevisionId: null,
    })
    mocks.auditFindMany.mockResolvedValueOnce([{ revisionId: 'gdrv_pub' }])

    const result = await repository.revisions('gdnc_1')
    expect(result[0]?.stats).toBeUndefined()
    expect(result[1]?.stats).toEqual({
      lines: 2,
      bytes: Buffer.byteLength(pubBody, 'utf8'),
      tokensEstimate: Math.ceil(Buffer.byteLength(pubBody, 'utf8') / 4),
    })
  })

  it('resolveRepositoryId matches by exact ID or normalized remote URL', async () => {
    mocks.repositoryFindFirst.mockResolvedValueOnce({ id: 'repo_exact' })
    expect(await repository.resolveRepositoryId('ten_a', 'repo_exact')).toBe(
      'repo_exact'
    )

    mocks.repositoryFindFirst.mockResolvedValueOnce(null)
    mocks.repositoryFindMany.mockResolvedValueOnce([
      { id: 'repo_other', url: 'https://gitlab.com/acme/other.git' },
      { id: 'repo_gh', url: 'git@GitHub.com:Acme/App.git' },
    ])
    expect(
      await repository.resolveRepositoryId(
        'ten_a',
        'HTTPS://github.com/Acme/App.git/'
      )
    ).toBe('repo_gh')

    mocks.repositoryFindFirst.mockResolvedValueOnce(null)
    mocks.repositoryFindMany.mockResolvedValueOnce([
      { id: 'repo_gh', url: 'https://github.com/Acme/App.git' },
    ])
    expect(
      await repository.resolveRepositoryId('ten_a', 'https://github.com/none')
    ).toBeNull()
  })

  it('promote creates organization artifact, revision 1, and audit entries in a transaction', async () => {
    const body = '# Strict TS\nUse strict.'
    mocks.artifactCreate.mockImplementation(async ({ data }) => ({
      ...data,
      stableRevisionId: null,
      canaryRevisionId: null,
      status: 'draft',
    }))
    mocks.revisionCreate.mockImplementation(async ({ data }) => ({
      ...data,
    }))
    mocks.auditCreateMany.mockResolvedValue({ count: 2 })

    const promoted = await repository.promote({
      targetArtifact: {
        slug: '.agents/rules/ts',
        name: '.agents/rules/ts',
        description: 'TS rules',
        kind: 'rule',
        ownerType: 'organization',
        ownerId: 'org_a',
        scopeType: 'organization',
        scopeId: 'org_a',
        organizationId: 'org_a',
        locked: false,
        sourceMode: 'projects',
        sourceRepositoryId: null,
        sourcePath: null,
        sourceRevision: null,
        sourceChecksum: null,
        sourceSyncedAt: null,
        protected: false,
      },
      revision: {
        bodyMarkdown: body,
        card: { summary: 'TS rules', rules: [] },
        applicability: sampleApplicability,
        enforcement: 'recommended',
        changeSummary: 'Promoted from mirror/.agents/rules/ts',
      },
      actor: {
        actorId: 'app_test',
        serviceAppId: 'app_test',
        operatorId: 'u1',
        operatorName: 'Operator',
      },
    })

    expect(promoted.artifact.slug).toBe('.agents/rules/ts')
    expect(promoted.artifact.scopeKey).toBe('organization:org_a')
    expect(promoted.revision.revision).toBe(1)
    expect(promoted.revision.stats).toBeUndefined()
    expect(mocks.auditCreateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.arrayContaining([
          expect.objectContaining({ action: 'created' }),
          expect.objectContaining({ action: 'drafted' }),
        ]),
      })
    )
  })

  it('briefSnapshotForExecution merges brief snapshot guidance ahead of execution fallback and entriesForRevisionIds loads pinned published entries', async () => {
    mocks.executionFindFirst.mockResolvedValueOnce({
      briefSnapshot: {
        takenAt: 200,
        preferences: [],
        decisions: [],
        guidance: [
          { slug: 'rules/old', revisionId: 'rev_wrong', kind: 'rule' },
          { slug: 'models/claude', revisionId: 'rev_model', kind: 'model-guide' },
        ],
      },
      brief: {
        snapshot: {
          takenAt: 100,
          preferences: [],
          decisions: [],
          guidance: [
            { slug: 'rules/old', revisionId: 'rev_pinned', kind: 'rule' },
          ],
        },
      },
    })

    const snap = await repository.briefSnapshotForExecution(
      'ten_a',
      'agex_1'
    )
    expect(snap?.guidance).toEqual([
      { slug: 'rules/old', revisionId: 'rev_pinned', kind: 'rule' },
      { slug: 'models/claude', revisionId: 'rev_model', kind: 'model-guide' },
    ])

    const body = '# Pinned'
    mocks.revisionFindMany.mockResolvedValueOnce([
      {
        id: 'rev_pinned',
        guidanceId: 'gdnc_old',
        revision: 1,
        bodyMarkdown: body,
        card: { summary: 'Pinned', rules: [] },
        applicability: sampleApplicability,
        enforcement: 'recommended',
        checksum: guidanceBodyDigest(body),
        source: 'console',
        changeSummary: 'Initial',
        createdByUserId: 'u1',
        createdAt: 100n,
        artifact: {
          id: 'gdnc_old',
          slug: 'rules/old',
          name: 'Old rule',
          description: 'Old',
          kind: 'rule',
          ownerType: 'organization',
          ownerId: 'org_a',
          scopeType: 'organization',
          scopeId: 'org_a',
          organizationId: 'org_a',
          scopeKey: 'organization:org_a',
          locked: false,
          sourceMode: 'projects',
          sourceRepositoryId: null,
          sourcePath: null,
          sourceRevision: null,
          sourceChecksum: null,
          sourceSyncedAt: null,
          protected: false,
          status: 'draft',
          managedBy: 'console',
          stableRevisionId: null,
          canaryRevisionId: null,
          createdAt: 100n,
          updatedAt: 100n,
        },
      },
    ])

    const entries = await repository.entriesForRevisionIds('org_a', [
      'rev_pinned',
    ])
    expect(entries).toHaveLength(1)
    expect(entries[0]?.artifact.stableRevisionId).toBe('rev_pinned')
    expect(entries[0]?.revision.stats).toEqual({
      lines: 1,
      bytes: Buffer.byteLength(body, 'utf8'),
      tokensEstimate: Math.ceil(Buffer.byteLength(body, 'utf8') / 4),
    })
  })

  it('resolveProjectId resolves by project id or case-insensitive project key', async () => {
    mocks.projectFindFirst.mockResolvedValueOnce({ id: 'prj_proj' })
    expect(await repository.resolveProjectId('ten_a', 'proj')).toBe('prj_proj')
    expect(mocks.projectFindFirst).toHaveBeenCalledWith({
      where: {
        tenantId: 'ten_a',
        OR: [{ id: 'proj' }, { key: 'PROJ' }],
      },
      select: { id: true },
    })

    mocks.projectFindFirst.mockResolvedValueOnce(null)
    expect(await repository.resolveProjectId('ten_a', 'NOPE')).toBeNull()
  })
})

describe('published entries cache', () => {
  beforeEach(() => {
    for (const fn of Object.values(mocks)) fn.mockReset()
    repository.clearPublishedCache()
    mocks.artifactFindMany.mockResolvedValue([])
    mocks.revisionFindMany.mockResolvedValue([])
  })

  it('loads once per published version and reloads when the version advances', async () => {
    mocks.versionFindMany.mockResolvedValue([{ version: 3 }])
    await repository.published('stable', 'org_1')
    await repository.published('stable', 'org_1')
    expect(mocks.artifactFindMany).toHaveBeenCalledTimes(1)
    mocks.versionFindMany.mockResolvedValue([{ version: 4 }])
    await repository.published('stable', 'org_1')
    expect(mocks.artifactFindMany).toHaveBeenCalledTimes(2)
    await repository.published('canary', 'org_1')
    expect(mocks.artifactFindMany).toHaveBeenCalledTimes(3)
  })
})
