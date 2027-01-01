import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { systemGuidanceSeed } from '@876/projects/guidance'

const prismaMock = vi.hoisted(() => ({
  repository: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
  },
  projectRepository: { findMany: vi.fn() },
  softwareBindingLink: { findMany: vi.fn() },
  projectTeam: { findMany: vi.fn() },
  guidanceArtifact: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    findUniqueOrThrow: vi.fn(),
    update: vi.fn(),
  },
  guidanceRevision: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    create: vi.fn(),
  },
  guidanceAudit: { create: vi.fn(), findMany: vi.fn() },
  guidanceVersion: { findMany: vi.fn() },
  verification: { create: vi.fn() },
  $transaction: vi.fn(),
  $queryRaw: vi.fn(),
}))

let publishedVersionCounter = 0
const authState = vi.hoisted(() => ({
  internalAuthorized: true,
  scopes: new Set<string>(['guidance.read', 'guidance.draft']),
  actorId: 'usr_alice',
  operatorName: 'Alice',
}))

vi.mock('../../db/index.js', () => ({ prisma: prismaMock }))
vi.mock('../../http/internal-auth.js', () => ({
  requireInternalKey: (
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    if (!authState.internalAuthorized) {
      res.status(403).json({ error: { code: 'projects/forbidden' } })
      return
    }
    res.locals.projectsAuth = {
      actorId: authState.actorId,
      operatorId: authState.actorId,
      operatorName: authState.operatorName,
    }
    next()
  },
}))
vi.mock('../../http/scoped-auth.js', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../http/scoped-auth.js')>()
  return {
    ...actual,
    authorizeAnyProjectsScope: async (
      _req: express.Request,
      scopes: readonly string[]
    ) => {
      const allowed = scopes.some((s) => authState.scopes.has(s))
      return allowed
        ? {
            ok: true as const,
            principal: {
              appId: 'cli',
              scopes: new Set(authState.scopes),
              operator: {
                userId: authState.actorId,
                displayName: authState.operatorName,
                permissions: new Set(authState.scopes),
              },
            },
          }
        : { ok: false as const }
    },
  }
})
vi.mock('../delivery/index.js', () => ({
  resolveEnabledTenant: vi.fn().mockResolvedValue({
    data: { id: 'org_1' },
    error: null,
  }),
  retrieveExecution: vi.fn(),
  getCompactRunContext: vi.fn(),
  listReportsByExecution: vi.fn(),
}))
vi.mock('../harness-sessions/index.js', () => ({ retrieveSession: vi.fn() }))
vi.mock('../preferences/index.js', () => ({
  agentPreferences: vi.fn().mockResolvedValue({ data: [], error: null }),
}))

const { createGuidanceRouter } = await import('./guidance.routes.js')
const service = await import('./guidance.service.js')

function sha(body: string): string {
  return createHash('sha256').update(body, 'utf8').digest('hex')
}

function makeArtifactRow(
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    id: 'gdnc_1',
    slug: 'versions',
    name: 'Versions',
    description: 'Version rules',
    kind: 'rule',
    scopeType: 'organization',
    scopeId: 'org_1',
    scopeKey: 'organization:org_1',
    organizationId: 'org_1',
    status: 'published',
    sourceMode: 'projects',
    sourceRepo: null,
    sourcePath: null,
    sourceRevision: null,
    sourceSyncedAt: null,
    managedBy: 'console',
    protected: false,
    stableRevisionId: 'gdrv_1',
    canaryRevisionId: null,
    createdAt: 1700000000n,
    updatedAt: 1700000000n,
    ...overrides,
  }
}

function makeRevisionRow(
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  const bodyMarkdown =
    (overrides.bodyMarkdown as string | undefined) ?? '# Versions\nStay v0.\n'
  return {
    id: 'gdrv_1',
    guidanceId: 'gdnc_1',
    revision: 1,
    bodyMarkdown,
    card: { summary: 'Stay v0', rules: ['Stay v0'] },
    applicability: {
      workIntents: [],
      roles: [],
      executionPatterns: [],
      harnesses: [],
      modelDevelopers: [],
      modelFamilies: [],
      models: [],
      projects: [],
      repositories: [],
      recoveryOnly: false,
      paths: [],
      tools: [],
      errorCodes: [],
    },
    enforcement: 'recommended',
    sizeLines: 2,
    sizeBytes: bodyMarkdown.length,
    checksum: `sha256:${sha(bodyMarkdown)}`,
    changeSummary: 'initial',
    source: 'console',
    createdByUserId: 'usr_1',
    createdAt: 1700000000n,
    ...overrides,
  }
}

describe('guidance sync API', () => {
  const app = express()
  app.use(express.json())
  app.use('/v1/organizations/:organizationId', createGuidanceRouter())

  beforeEach(() => {
    vi.clearAllMocks()
    // Every test publishes different rows; a fresh version keeps the published cache cold.
    prismaMock.guidanceVersion.findMany.mockImplementation(async () => [
      { version: ++publishedVersionCounter },
    ])
    authState.internalAuthorized = true
    authState.scopes = new Set(['guidance.read', 'guidance.draft'])
    prismaMock.$transaction.mockImplementation(
      async (cb: (tx: typeof prismaMock) => Promise<unknown>) => cb(prismaMock)
    )
    prismaMock.$queryRaw.mockResolvedValue([])
    prismaMock.guidanceArtifact.findUnique.mockResolvedValue(makeArtifactRow())
    prismaMock.guidanceArtifact.findUniqueOrThrow.mockResolvedValue(
      makeArtifactRow()
    )
    prismaMock.guidanceArtifact.update.mockResolvedValue({})
    prismaMock.guidanceAudit.findMany.mockResolvedValue([])
  })

  it('resolves org and team rules, software-bound projects, and canary channels via GET /guidance/for-repository', async () => {
    prismaMock.repository.findFirst.mockResolvedValueOnce(null)
    prismaMock.repository.findMany.mockResolvedValueOnce([
      { id: 'repo_1', url: 'https://github.com/876/api.git' },
    ])
    prismaMock.projectRepository.findMany.mockResolvedValueOnce([])
    prismaMock.softwareBindingLink.findMany.mockResolvedValueOnce([
      { projectId: 'prj_soft' },
    ])
    prismaMock.projectTeam.findMany.mockResolvedValueOnce([
      { teamId: 'team_lead', role: 'lead' },
    ])

    const orgRule = makeArtifactRow({
      id: 'gdnc_org',
      slug: 'code-style',
      kind: 'rule',
      stableRevisionId: 'gdrv_org_1',
      canaryRevisionId: 'gdrv_org_2',
    })
    const teamOverride = makeArtifactRow({
      id: 'gdnc_team',
      slug: 'code-style',
      kind: 'rule',
      scopeType: 'team',
      scopeId: 'team_lead',
      scopeKey: 'team:team_lead',
      stableRevisionId: 'gdrv_team_1',
    })
    const skillScopedToProject = makeArtifactRow({
      id: 'gdnc_skill',
      slug: 'deploy-skill',
      kind: 'skill',
      stableRevisionId: 'gdrv_skill_1',
    })
    const excludedOtherRepo = makeArtifactRow({
      id: 'gdnc_other',
      slug: 'other-repo',
      kind: 'rule',
      stableRevisionId: 'gdrv_other_1',
    })
    const mirrored = makeArtifactRow({
      id: 'gdnc_mirrored',
      slug: 'mirrored-agents',
      kind: 'rule',
      sourceMode: 'mirrored',
      stableRevisionId: 'gdrv_mirrored_1',
    })

    prismaMock.guidanceArtifact.findMany.mockResolvedValueOnce([
      orgRule,
      teamOverride,
      skillScopedToProject,
      excludedOtherRepo,
      mirrored,
    ])
    prismaMock.guidanceRevision.findMany.mockResolvedValueOnce([
      makeRevisionRow({
        id: 'gdrv_team_1',
        guidanceId: 'gdnc_team',
        revision: 3,
        bodyMarkdown: '# Team style\n',
      }),
      makeRevisionRow({
        id: 'gdrv_skill_1',
        guidanceId: 'gdnc_skill',
        revision: 2,
        bodyMarkdown: '# Deploy skill\n',
        applicability: {
          workIntents: [],
          roles: [],
          executionPatterns: [],
          harnesses: [],
          modelDevelopers: [],
          modelFamilies: [],
          models: [],
          projects: ['prj_soft'],
          repositories: [],
          recoveryOnly: false,
          paths: [],
          tools: [],
          errorCodes: [],
        },
      }),
      makeRevisionRow({
        id: 'gdrv_other_1',
        guidanceId: 'gdnc_other',
        revision: 1,
        bodyMarkdown: '# Other\n',
        applicability: {
          workIntents: [],
          roles: [],
          executionPatterns: [],
          harnesses: [],
          modelDevelopers: [],
          modelFamilies: [],
          models: [],
          projects: ['prj_else'],
          repositories: [],
          recoveryOnly: false,
          paths: [],
          tools: [],
          errorCodes: [],
        },
      }),
    ])

    const res = await request(app)
      .get('/v1/organizations/org_1/guidance/for-repository')
      .query({ repository: 'git@github.com:876/api.git' })

    expect(res.status).toBe(200)
    expect(res.body.data.repositoryId).toBe('repo_1')
    expect(
      res.body.data.files.map((f: { targetPath: string }) => f.targetPath)
    ).toEqual([
      '.agents/rules/code-style.md',
      '.agents/skills/deploy-skill/SKILL.md',
    ])
    expect(res.body.data.files[0]).toMatchObject({
      slug: 'code-style',
      kind: 'rule',
      scopeType: 'team',
      revision: 3,
      channel: 'stable',
    })
    expect(res.body.data.files[1]).toMatchObject({
      slug: 'deploy-skill',
      kind: 'skill',
      revision: 2,
      channel: 'stable',
    })
  })

  it('serves canary revisions where present and omits canary flag where only stable exists', async () => {
    prismaMock.repository.findFirst.mockResolvedValueOnce({ id: 'repo_1' })
    prismaMock.projectRepository.findMany.mockResolvedValueOnce([])
    prismaMock.softwareBindingLink.findMany.mockResolvedValueOnce([])

    prismaMock.guidanceArtifact.findMany.mockResolvedValueOnce([
      makeArtifactRow({
        id: 'gdnc_can',
        slug: 'with-canary',
        stableRevisionId: 'gdrv_s1',
        canaryRevisionId: 'gdrv_c2',
      }),
      makeArtifactRow({
        id: 'gdnc_stb',
        slug: 'stable-only',
        stableRevisionId: 'gdrv_s2',
        canaryRevisionId: null,
      }),
    ])
    prismaMock.guidanceRevision.findMany.mockResolvedValueOnce([
      makeRevisionRow({
        id: 'gdrv_c2',
        guidanceId: 'gdnc_can',
        revision: 2,
        bodyMarkdown: '# Canary\n',
      }),
      makeRevisionRow({
        id: 'gdrv_s2',
        guidanceId: 'gdnc_stb',
        revision: 1,
        bodyMarkdown: '# Stable only\n',
      }),
    ])

    const res = await service.forRepository('org_1', 'repo_1', 'canary')
    expect('code' in res).toBe(false)
    if (!('code' in res)) {
      expect(res.files).toHaveLength(2)
      const bySlug = new Map(res.files.map((f) => [f.slug, f]))
      expect(bySlug.get('with-canary')?.channel).toBe('canary')
      expect(bySlug.get('with-canary')?.revision).toBe(2)
      expect(bySlug.get('stable-only')?.channel).toBe('stable')
      expect(bySlug.get('stable-only')?.revision).toBe(1)
    }
  })

  it('delivers platform organization-scoped rules to unregistered repositories while excluding mirrored and cross-org rules', async () => {
    const seedEntry = systemGuidanceSeed.find(
      (entry) => entry.artifact.slug === 'projects/delivery-lifecycle'
    )!
    prismaMock.repository.findFirst.mockResolvedValueOnce(null)
    prismaMock.repository.findMany.mockResolvedValueOnce([])

    const platformDeliveryRule = makeArtifactRow({
      id: 'gdnc_platform_delivery',
      slug: seedEntry.artifact.slug,
      name: seedEntry.artifact.name,
      description: seedEntry.artifact.description,
      kind: 'rule',
      ownerType: 'system',
      ownerId: null,
      scopeType: 'organization',
      scopeId: null,
      scopeKey: 'organization:*',
      organizationId: null,
      sourceMode: 'projects',
      managedBy: 'seed',
      stableRevisionId: 'gdrv_platform_delivery_1',
    })
    const platformMirroredRule = makeArtifactRow({
      id: 'gdnc_platform_mirrored',
      slug: 'projects/mirrored-platform',
      kind: 'rule',
      ownerType: 'system',
      ownerId: null,
      scopeType: 'organization',
      scopeId: null,
      scopeKey: 'organization:*',
      organizationId: null,
      sourceMode: 'mirrored',
      stableRevisionId: 'gdrv_platform_mirrored_1',
    })
    const platformOrgGuide = makeArtifactRow({
      id: 'gdnc_platform_guide',
      slug: 'projects/planning-folder',
      kind: 'guide',
      ownerType: 'system',
      ownerId: null,
      scopeType: 'organization',
      scopeId: null,
      scopeKey: 'organization:*',
      organizationId: null,
      sourceMode: 'projects',
      managedBy: 'seed',
      stableRevisionId: 'gdrv_platform_guide_1',
    })
    const platformSystemRule = makeArtifactRow({
      id: 'gdnc_platform_system_rule',
      slug: 'projects/release-notes',
      kind: 'rule',
      ownerType: 'system',
      ownerId: null,
      scopeType: 'system',
      scopeId: null,
      scopeKey: 'system:*',
      organizationId: null,
      sourceMode: 'projects',
      managedBy: 'seed',
      stableRevisionId: 'gdrv_platform_system_rule_1',
    })
    const otherOrgMirrored = makeArtifactRow({
      id: 'gdnc_other_mirrored',
      slug: 'other-org-mirrored',
      kind: 'rule',
      ownerType: 'organization',
      ownerId: 'org_2',
      scopeType: 'organization',
      scopeId: 'org_2',
      scopeKey: 'organization:org_2',
      organizationId: 'org_2',
      sourceMode: 'mirrored',
      stableRevisionId: 'gdrv_other_mirrored_1',
    })
    const otherOrgTeamRule = makeArtifactRow({
      id: 'gdnc_other_team',
      slug: 'other-org-team-rule',
      kind: 'rule',
      ownerType: 'organization',
      ownerId: 'org_2',
      scopeType: 'team',
      scopeId: 'team_other',
      scopeKey: 'team:team_other',
      organizationId: 'org_2',
      sourceMode: 'projects',
      stableRevisionId: 'gdrv_other_team_1',
    })

    prismaMock.guidanceArtifact.findMany.mockResolvedValueOnce([
      platformDeliveryRule,
      platformMirroredRule,
      platformOrgGuide,
      platformSystemRule,
      otherOrgMirrored,
      otherOrgTeamRule,
    ])
    prismaMock.guidanceRevision.findMany.mockResolvedValueOnce([
      makeRevisionRow({
        id: 'gdrv_platform_delivery_1',
        guidanceId: 'gdnc_platform_delivery',
        revision: 1,
        bodyMarkdown: seedEntry.revision.bodyMarkdown,
        enforcement: 'mandatory',
        source: 'seed',
      }),
      makeRevisionRow({
        id: 'gdrv_platform_mirrored_1',
        guidanceId: 'gdnc_platform_mirrored',
        revision: 1,
        bodyMarkdown: '# Mirrored\n',
      }),
      makeRevisionRow({
        id: 'gdrv_platform_guide_1',
        guidanceId: 'gdnc_platform_guide',
        revision: 1,
        bodyMarkdown: '# Planning folder\n',
      }),
      makeRevisionRow({
        id: 'gdrv_platform_system_rule_1',
        guidanceId: 'gdnc_platform_system_rule',
        revision: 1,
        bodyMarkdown: '# Release notes\n',
      }),
      makeRevisionRow({
        id: 'gdrv_other_mirrored_1',
        guidanceId: 'gdnc_other_mirrored',
        revision: 1,
        bodyMarkdown: '# Other mirrored\n',
      }),
      makeRevisionRow({
        id: 'gdrv_other_team_1',
        guidanceId: 'gdnc_other_team',
        revision: 1,
        bodyMarkdown: '# Other team\n',
      }),
    ])

    const res = await service.forRepository(
      'org_1',
      'https://github.com/acme/unregistered.git'
    )
    expect('code' in res).toBe(false)
    if (!('code' in res)) {
      expect(res.organizationId).toBe('org_1')
      expect(res.repositoryId).toBeNull()
      expect(res.files).toHaveLength(1)
      expect(res.files[0]).toMatchObject({
        guidanceId: 'gdnc_platform_delivery',
        slug: 'projects/delivery-lifecycle',
        kind: 'rule',
        scopeType: 'organization',
        scopeId: null,
        channel: 'stable',
        revision: 1,
        targetPath: '.agents/rules/projects/delivery-lifecycle.md',
        body: seedEntry.revision.bodyMarkdown,
        sha256: sha(seedEntry.revision.bodyMarkdown),
      })
    }
  })

  it('requires guidance.draft on POST /guidance/:guidanceId/proposals and creates a draft leaving pointers unchanged', async () => {
    authState.scopes = new Set(['guidance.read'])
    const denied = await request(app)
      .post('/v1/organizations/org_1/guidance/gdnc_1/proposals')
      .send({ body: '# Local edit\n', repository: '876/api' })
    expect(denied.status).toBe(403)

    authState.scopes = new Set(['guidance.draft'])
    prismaMock.guidanceArtifact.findFirst.mockResolvedValueOnce(
      makeArtifactRow({
        id: 'gdnc_1',
        stableRevisionId: 'gdrv_1',
        canaryRevisionId: null,
      })
    )
    prismaMock.guidanceRevision.findMany.mockResolvedValueOnce([
      makeRevisionRow({ id: 'gdrv_1', revision: 4 }),
    ])
    prismaMock.repository.findFirst.mockResolvedValueOnce({
      id: 'repo_1',
      name: 'api',
      url: 'https://github.com/876/api',
      githubConnection: { fullName: '876/api' },
    })
    prismaMock.guidanceRevision.findFirst.mockResolvedValueOnce({ revision: 4 })
    prismaMock.guidanceRevision.create.mockResolvedValueOnce(
      makeRevisionRow({
        id: 'gdrv_5',
        revision: 5,
        bodyMarkdown: '# Local edit\n',
        changeSummary: 'Proposed from 876/api by Alice',
      })
    )

    const ok = await request(app)
      .post('/v1/organizations/org_1/guidance/gdnc_1/proposals')
      .send({ body: '# Local edit\n', repository: 'repo_1' })

    expect(ok.status).toBe(201)
    expect(ok.body.data.revision.revision).toBe(5)
    expect(ok.body.data.revision.changeSummary).toBe(
      'Proposed from 876/api by Alice'
    )
    expect(prismaMock.guidanceRevision.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          changeSummary: 'Proposed from 876/api by Alice',
          source: 'api',
        }),
      })
    )
    expect(prismaMock.guidanceArtifact.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.not.objectContaining({
          stableRevisionId: expect.anything(),
          canaryRevisionId: expect.anything(),
        }),
      })
    )
  })

  it('records standards-check Verifications on POST /repositories/:repositoryId/standards-checks', async () => {
    prismaMock.repository.findFirst.mockResolvedValueOnce({
      id: 'repo_1',
      name: 'api',
      url: 'https://github.com/876/api',
      githubConnection: { fullName: '876/api' },
    })
    prismaMock.verification.create.mockResolvedValueOnce({ id: 'ver_1' })

    const res = await request(app)
      .post('/v1/organizations/org_1/repositories/repo_1/standards-checks')
      .send({
        result: 'findings',
        findings: [
          {
            kind: 'edited',
            path: '.agents/rules/versions.md',
            slug: 'versions',
            revision: 1,
          },
        ],
        lock: {
          organization: 'org_1',
          generatedAt: '2026-11-15T18:00:00.000Z',
          files: [
            {
              path: '.agents/rules/versions.md',
              slug: 'versions',
              revision: 1,
              sha256: 'abc',
            },
          ],
        },
      })

    expect(res.status).toBe(201)
    expect(res.body.data).toMatchObject({
      repositoryId: 'repo_1',
      result: 'findings',
      status: 'failed',
      findingCount: 1,
    })
    expect(prismaMock.verification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tenantId: 'org_1',
          runId: null,
          subjectType: 'repository',
          subjectId: 'repo_1',
          kind: 'standards-check',
          status: 'failed',
          failureCount: 1,
        }),
      })
    )
  })
})
