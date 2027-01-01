import { isProjectsError } from '../../http/errors.js'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  guidanceArtifactInputSchema,
  guidanceResolveInputSchema,
  type GuidanceArtifactInput,
} from '@876/projects/guidance'
import { guidanceBodyDigest } from '@876/projects/guidance/digest'

const repository = vi.hoisted(() => ({
  list: vi.fn(),
  candidates: vi.fn(),
  retrieveExact: vi.fn(),
  retrieveRevision: vi.fn(),
  wasPublished: vi.fn(),
  published: vi.fn(),
  publishedVersion: vi.fn().mockResolvedValue(0),
  create: vi.fn(),
  draft: vi.fn(),
  release: vi.fn(),
  retrievePlatform: vi.fn(),
  revisions: vi.fn(),
  serviceActor: vi.fn().mockImplementation((actorId: string) => ({
    actorId,
    serviceAppId: actorId,
    operatorId: null,
    operatorName: actorId,
  })),
  projectBelongsToTenant: vi.fn(),
  resolveProjectId: vi.fn(),
  teamBelongsToTenant: vi.fn(),
  leadTeamId: vi.fn(),
  issueTeamId: vi.fn(),
  retrieveById: vi.fn(),
  promote: vi.fn(),
  resolveRepositoryId: vi.fn().mockResolvedValue(null),
  briefSnapshotForExecution: vi.fn().mockResolvedValue(null),
  entriesForRevisionIds: vi.fn().mockResolvedValue([]),
  recordExposure: vi.fn(),
}))
vi.mock('./guidance.repository.js', () => repository)
const delivery = vi.hoisted(() => ({
  getCompactRunContext: vi.fn(),
  retrieveExecution: vi.fn(),
}))
vi.mock('../delivery/index.js', () => ({
  resolveEnabledTenant: async () => ({ data: { id: 'ten_a' }, error: null }),
  retrieveExecution: delivery.retrieveExecution,
  getCompactRunContext: delivery.getCompactRunContext,
  listReportsByExecution: vi.fn(),
}))
const agentPreferences = vi.hoisted(() => vi.fn())
const resolveForProject = vi.hoisted(() =>
  vi.fn().mockResolvedValue({ data: [], error: null })
)
vi.mock('../preferences/index.js', () => ({
  agentPreferences,
  resolveForProject,
}))
vi.mock('../harness-sessions/index.js', () => ({ retrieveSession: vi.fn() }))
// Built-in sourced guidance (customers, delivery library) is out of scope here.
vi.mock('./guidance.sources.js', () => ({
  guidanceSources: [],
  sourcedGuidance: async () => [],
}))

const service = await import('./guidance.service.js')

async function resolveOk(...args: Parameters<typeof service.resolve>) {
  const result = await service.resolve(...args)
  if (isProjectsError(result))
    throw new Error(`resolve failed: ${result.code} ${result.message}`)
  return result
}

const row = (id: string, fields: Record<string, unknown> = {}) => ({
  id,
  slug: 'rules/api',
  status: 'published',
  stableRevisionId: `${id}_r`,
  canaryRevisionId: null,
  scopeType: 'system',
  scopeId: null,
  organizationId: null,
  locked: false,
  ...fields,
})
const orgRow = (id: string, org: string, fields = {}) =>
  row(id, {
    scopeType: 'organization',
    scopeId: org,
    organizationId: org,
    ...fields,
  })
const projectRow = (id: string) =>
  row(id, {
    scopeType: 'project',
    scopeId: 'prj_1',
    organizationId: 'org_a',
  })
const input = (fields: Record<string, unknown>): GuidanceArtifactInput =>
  ({
    ...guidanceArtifactInputSchema.parse({
      slug: 'rules/api',
      name: 'API',
      description: '',
      kind: 'rule',
    }),
    ...fields,
  }) as GuidanceArtifactInput
const winner = (result: unknown) =>
  (result as { artifact: { id: string } }).artifact.id

beforeEach(() => {
  vi.resetAllMocks()
  const body = '# Rule'
  repository.retrieveRevision.mockResolvedValue({
    id: 'rev',
    bodyMarkdown: body,
    checksum: guidanceBodyDigest(body),
  })
  repository.wasPublished.mockResolvedValue(true)
  repository.projectBelongsToTenant.mockResolvedValue(true)
  repository.resolveProjectId.mockImplementation(
    async (_tenantId: string, ref: string) => ref
  )
  repository.teamBelongsToTenant.mockResolvedValue(true)
  repository.leadTeamId.mockResolvedValue(null)
  repository.issueTeamId.mockResolvedValue(null)
  repository.create.mockImplementation(async (value) => value)
})

describe('tenant-aware guidance reads', () => {
  it('never lets another organization win a slug', async () => {
    repository.candidates.mockResolvedValue([
      row('system'),
      orgRow('other', 'org_b'),
    ])
    expect(winner(await service.retrieve('org_a', 'rules/api'))).toBe('system')
    expect(repository.candidates).toHaveBeenCalledWith('org_a', 'rules/api')
  })
  it('returns the project rule over the organization rule', async () => {
    repository.candidates.mockResolvedValue([
      orgRow('org', 'org_a'),
      projectRow('project'),
    ])
    expect(
      winner(
        await service.retrieve('org_a', 'rules/api', { projectId: 'prj_1' })
      )
    ).toBe('project')
  })
  it('keeps a locked organization rule above a project rule', async () => {
    repository.candidates.mockResolvedValue([
      orgRow('org', 'org_a', { locked: true }),
      projectRow('project'),
    ])
    expect(
      winner(
        await service.retrieve('org_a', 'rules/api', { projectId: 'prj_1' })
      )
    ).toBe('org')
  })
  it('drops a project that belongs to another tenant', async () => {
    repository.resolveProjectId.mockResolvedValue(null)
    expect(
      await service.scopesFor('ten_a', 'org_a', { projectId: 'prj_x' })
    ).toEqual({ organizationId: 'org_a', projectId: undefined, teamIds: [] })
  })
  it('orders lead team, issue team, then requested teams', async () => {
    repository.leadTeamId.mockResolvedValue('t_lead')
    repository.issueTeamId.mockResolvedValue('t_issue')
    repository.published.mockResolvedValue([])
    expect(
      await service.scopesFor('ten_a', 'org_a', {
        projectId: 'prj_1',
        issueId: 'iss_1',
        teamIds: ['t_x', 't_lead'],
      })
    ).toEqual({
      organizationId: 'org_a',
      projectId: 'prj_1',
      teamIds: ['t_lead', 't_issue', 't_x'],
    })
    await resolveOk(
      'org_a',
      guidanceResolveInputSchema.parse({ repoContract: 'current' })
    )
    expect(repository.published).toHaveBeenCalledWith('stable', 'org_a')
  })
  it('returns agent-visible preferences from resolve', async () => {
    const entry = {
      key: 'writing.style',
      value: 'plain',
      source: 'default',
      sourceScopeId: null,
      lockedBy: null,
      revision: null,
      enforced: false,
    }
    repository.published.mockResolvedValue([])
    agentPreferences.mockResolvedValue({ data: [entry], error: null })
    const result = await resolveOk(
      'org_a',
      guidanceResolveInputSchema.parse({ projectId: 'prj_1' })
    )
    expect(agentPreferences).toHaveBeenCalledWith('org_a', 'prj_1')
    expect(result).toMatchObject({ preferences: [entry] })
  })
})

describe('documentation compliance', () => {
  const runContext = (state: string | null) => ({
    error: null,
    data: {
      run: { executionPattern: 'direct' },
      taskCounts: { total: 1 },
      executions: [],
      trackingHealth: {
        requirements: state ? [{ kind: 'documentation', state }] : [],
      },
    },
  })
  const resolveAt = (boundary: 'startup' | 'completion') =>
    resolveOk(
      'org_a',
      guidanceResolveInputSchema.parse({
        projectId: 'prj_1',
        runId: 'run_1',
        boundary,
      })
    )
  beforeEach(() => {
    repository.published.mockResolvedValue([])
    agentPreferences.mockResolvedValue({ data: [], error: null })
  })
  it.each([
    ['missing', 'open'],
    ['pending', 'open'],
    ['satisfied', 'ready'],
    ['not-required', 'not-required'],
  ])('reports a %s requirement as %s', async (state, docs) => {
    delivery.getCompactRunContext.mockResolvedValue(runContext(state))
    expect(await resolveAt('startup')).toMatchObject({ compliance: { docs } })
  })
  it('is not required when the Run has no documentation requirement', async () => {
    delivery.getCompactRunContext.mockResolvedValue(runContext(null))
    expect(await resolveAt('completion')).toMatchObject({
      compliance: { docs: 'not-required' },
    })
  })
  it('warns DOCS_OPEN at the completion boundary and not at startup', async () => {
    delivery.getCompactRunContext.mockResolvedValue(runContext('missing'))
    expect((await resolveAt('completion')).warnings).toContainEqual({
      code: 'DOCS_OPEN',
      message:
        'Documentation is still open. Run the docs.check workflow with your changed paths and resolve each requirement before you finish.',
    })
    expect(
      (await resolveAt('startup')).warnings.map((warning) => warning.code)
    ).not.toContain('DOCS_OPEN')
  })
  it('does not warn when documentation is satisfied', async () => {
    delivery.getCompactRunContext.mockResolvedValue(runContext('satisfied'))
    expect(
      (await resolveAt('completion')).warnings.map((warning) => warning.code)
    ).not.toContain('DOCS_OPEN')
  })
})

describe('tenant-aware guidance creation', () => {
  const actor = { actorId: 'actor' }
  const organizationOwned = {
    organizationId: 'org_a',
    ownerType: 'organization',
    ownerId: 'org_a',
  }
  it('rejects a project outside the tenant', async () => {
    repository.projectBelongsToTenant.mockResolvedValue(false)
    const result = await service.create(
      'org_a',
      input({ scopeType: 'project', scopeId: 'prj_x', ...organizationOwned }),
      actor
    )
    expect(result).toMatchObject({ code: 'projects/guidance-scope-invalid' })
    expect(repository.create).not.toHaveBeenCalled()
  })
  it('rejects another organization as the scope', async () => {
    const result = await service.create(
      'org_a',
      input({
        scopeType: 'organization',
        scopeId: 'org_b',
        organizationId: 'org_b',
      }),
      actor
    )
    expect(result).toMatchObject({ code: 'projects/guidance-scope-invalid' })
  })
  it('takes ownership from the route, not the body', async () => {
    await service.create(
      'org_a',
      input({
        scopeType: 'team',
        scopeId: 't_1',
        organizationId: 'org_b',
        ownerType: 'system',
      }),
      actor
    )
    expect(repository.create.mock.calls[0]![0]).toMatchObject(organizationOwned)
  })
  it('allows scoped guidance of any kind', async () => {
    const result = await service.create(
      'org_a',
      input({
        kind: 'skill',
        scopeType: 'project',
        scopeId: 'prj_1',
        ...organizationOwned,
      }),
      actor
    )
    expect(result).toMatchObject({ kind: 'skill', scopeId: 'prj_1' })
  })
  it('reports a duplicate scope and slug', async () => {
    repository.create.mockRejectedValue({ code: 'P2002' })
    const result = await service.create('org_a', input({}), actor)
    expect(result).toMatchObject({ code: 'projects/guidance-release-invalid' })
  })
  it('isolates system and organization edits by exact scope', async () => {
    repository.retrieveExact.mockResolvedValueOnce(row('sys_art'))
    repository.draft.mockResolvedValueOnce({
      revision: { id: 'rev_1', revision: 1 },
      drift: false,
    })
    await service.draft(
      'org_a',
      'rules/api',
      { scopeType: 'system', scopeId: null },
      {
        bodyMarkdown: '# System edit',
        changeSummary: 'sys',
      } as Parameters<typeof service.draft>[3],
      actor
    )
    expect(repository.retrieveExact).toHaveBeenCalledWith(
      'org_a',
      'rules/api',
      'system',
      null
    )
    expect(repository.draft).toHaveBeenCalledWith(
      'sys_art',
      {
        bodyMarkdown: '# System edit',
        changeSummary: 'sys',
      } as Parameters<typeof service.draft>[3],
      actor,
      'console'
    )
  })

  it('auto-publishes cards, projects-core, planning-folder, progressive-docs and delivery-lifecycle while keeping troubleshooting as drafts', async () => {
    const seedActor = {
      actorId: 'system-seed',
      serviceAppId: 'system-seed',
      operatorId: null,
      operatorName: 'system-seed',
    }
    repository.serviceActor.mockReturnValue(seedActor)
    repository.retrievePlatform.mockImplementation(
      async (slug: string, scopeType: string) => {
        if (
          scopeType === 'system' &&
          (slug === 'projects/planning-folder' ||
            slug === 'projects/progressive-docs')
        ) {
          return null
        }
        return {
          id: `art_${slug}`,
          slug,
          scopeType,
          status: 'draft',
          protected: slug === 'projects-core',
          canaryRevisionId: null,
          stableRevisionId: null,
        }
      }
    )
    repository.revisions.mockResolvedValue([])
    repository.draft.mockImplementation(async (guidanceId: string) => ({
      revision: { id: `rev_${guidanceId}`, revision: 1 },
      drift: false,
    }))
    repository.release.mockResolvedValue({ error: null })

    const results = await service.syncSeed()
    expect(results).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          slug: 'projects-core',
          state: 'drafted',
        }),
        expect.objectContaining({
          slug: 'projects/planning-folder',
          state: 'drafted',
        }),
        expect.objectContaining({
          slug: 'projects/progressive-docs',
          state: 'drafted',
        }),
        expect.objectContaining({
          slug: 'projects/delivery-lifecycle',
          state: 'drafted',
        }),
        expect.objectContaining({
          slug: 'projects/troubleshooting/route-suspended',
          state: 'drafted',
        }),
        expect.objectContaining({
          slug: 'projects/troubleshooting/delegate-environment',
          state: 'drafted',
        }),
      ])
    )
    const releasedIds = new Set(
      repository.release.mock.calls.map(([guidanceId]) => guidanceId)
    )
    expect(releasedIds).toContain('art_projects-core')
    expect(releasedIds).toContain('art_projects/planning-folder')
    expect(releasedIds).toContain('art_projects/progressive-docs')
    expect(releasedIds).toContain('art_projects/delivery-lifecycle')
    expect(releasedIds).not.toContain('art_projects/release-notes')
    expect(repository.release).toHaveBeenCalledWith(
      'art_projects/delivery-lifecycle',
      'rev_art_projects/delivery-lifecycle',
      'publish-canary',
      seedActor,
      null
    )
    expect(repository.release).toHaveBeenCalledWith(
      'art_projects/delivery-lifecycle',
      'rev_art_projects/delivery-lifecycle',
      'promote-stable',
      seedActor,
      null
    )
    for (const guidanceId of releasedIds) {
      expect(guidanceId).toMatch(
        /^art_(?:projects\/cards\/|projects-core$|projects\/planning-folder$|projects\/progressive-docs$|projects\/(?:delivery-lifecycle|index|titles|writing|templates|work-management|git-and-releases)$)/
      )
      expect(guidanceId).not.toMatch(/projects\/troubleshooting\//)
    }
  })

  it('retires an orphaned system-scope projects/planning-folder artifact when syncing organization-scope required guides', async () => {
    const seedActor = {
      actorId: 'system-seed',
      serviceAppId: 'system-seed',
      operatorId: null,
      operatorName: 'system-seed',
    }
    repository.serviceActor.mockReturnValue(seedActor)
    repository.retrievePlatform.mockImplementation(
      async (slug: string, scopeType: string) => {
        if (slug === 'projects/planning-folder' && scopeType === 'system') {
          return {
            id: 'art_legacy_sys_planning',
            slug,
            scopeType: 'system',
            scopeId: null,
            status: 'draft',
            protected: false,
            canaryRevisionId: null,
            stableRevisionId: null,
          }
        }
        if (
          slug === 'projects/planning-folder' &&
          scopeType === 'organization'
        ) {
          return null
        }
        if (slug === 'projects/progressive-docs' && scopeType === 'system') {
          return {
            id: 'art_legacy_sys_docs_retired',
            slug,
            scopeType: 'system',
            scopeId: null,
            status: 'retired',
            protected: false,
            canaryRevisionId: null,
            stableRevisionId: null,
          }
        }
        return {
          id: `art_${scopeType}_${slug}`,
          slug,
          scopeType,
          scopeId: null,
          status: 'draft',
          protected: slug === 'projects-core',
          canaryRevisionId: null,
          stableRevisionId: null,
        }
      }
    )
    repository.create.mockImplementation(
      async (artifact: { slug: string; scopeType: string }) => ({
        ...artifact,
        id: `art_created_${artifact.scopeType}_${artifact.slug}`,
        status: 'draft',
        canaryRevisionId: null,
        stableRevisionId: null,
      })
    )
    repository.revisions.mockResolvedValue([])
    repository.draft.mockImplementation(async (guidanceId: string) => ({
      revision: { id: `rev_${guidanceId}`, revision: 1 },
      drift: false,
    }))
    repository.release.mockResolvedValue({ error: null })

    await service.syncSeed()

    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        slug: 'projects/planning-folder',
        scopeType: 'organization',
        scopeId: null,
      }),
      seedActor
    )
    expect(repository.release).toHaveBeenCalledWith(
      'art_created_organization_projects/planning-folder',
      'rev_art_created_organization_projects/planning-folder',
      'promote-stable',
      seedActor,
      null
    )
    expect(repository.release).toHaveBeenCalledWith(
      'art_legacy_sys_planning',
      null,
      'retire',
      seedActor,
      null
    )
    expect(repository.release).not.toHaveBeenCalledWith(
      'art_legacy_sys_docs_retired',
      expect.anything(),
      'retire',
      expect.anything(),
      expect.anything()
    )
  })

  it('resolves project keys from .876/project.json to canonical project IDs in scopesFor and resolve', async () => {
    repository.resolveProjectId.mockImplementation(
      async (_tenantId: string, ref: string) =>
        ref.toUpperCase() === 'PROJ' ? 'prj_proj' : null
    )
    repository.leadTeamId.mockResolvedValue('team_lead')
    repository.published.mockResolvedValue([])
    agentPreferences.mockResolvedValue({ data: [], error: null })

    const scopes = await service.scopesFor('ten_a', 'org_a', {
      projectId: 'PROJ',
    })
    expect(scopes).toEqual({
      organizationId: 'org_a',
      projectId: 'prj_proj',
      teamIds: ['team_lead'],
    })

    await resolveOk(
      'org_a',
      guidanceResolveInputSchema.parse({
        projectId: 'PROJ',
        repoContract: 'current',
      })
    )
    expect(agentPreferences).toHaveBeenCalledWith('org_a', 'prj_proj')

    const unknownScopes = await service.scopesFor('ten_a', 'org_a', {
      projectId: 'UNKNOWN',
    })
    expect(unknownScopes).toEqual({
      organizationId: 'org_a',
      projectId: undefined,
      teamIds: [],
    })
  })
})

describe('Phase 14a shared rule applicability, promote, snapshot pinning, and D19 stats', () => {
  function publishedEntry(opts: {
    id: string
    slug: string
    scopeType?: 'system' | 'organization' | 'team' | 'project'
    scopeId?: string | null
    revision?: number
    revisionId?: string
    bodyMarkdown?: string
    projects?: string[]
    repositories?: string[]
  }) {
    const scopeType = opts.scopeType ?? 'organization'
    const scopeId = opts.scopeId ?? (scopeType === 'system' ? null : 'org_a')
    const revision = opts.revision ?? 1
    const revisionId = opts.revisionId ?? `${opts.id}_rev_${revision}`
    const bodyMarkdown = opts.bodyMarkdown ?? `# ${opts.slug}\nBody`
    return {
      artifact: {
        id: opts.id,
        slug: opts.slug,
        name: opts.slug,
        description: `Description ${opts.slug}`,
        kind: 'rule' as const,
        ownerType:
          scopeType === 'system'
            ? ('system' as const)
            : ('organization' as const),
        ownerId: scopeType === 'system' ? null : 'org_a',
        scopeType,
        scopeId,
        organizationId: scopeType === 'system' ? null : 'org_a',
        scopeKey:
          scopeType === 'system'
            ? 'system'
            : `${scopeType}:${scopeId ?? 'org_a'}`,
        locked: false,
        sourceMode: 'projects' as const,
        protected: false,
        status: 'published' as const,
        managedBy: 'console' as const,
        stableRevisionId: revisionId,
        canaryRevisionId: null,
        createdAt: 100,
        updatedAt: 100,
      },
      revision: {
        id: revisionId,
        guidanceId: opts.id,
        revision,
        bodyMarkdown,
        card: { summary: `Summary ${opts.slug}`, rules: [] },
        applicability: {
          workIntents: [],
          roles: [],
          executionPatterns: [],
          harnesses: [],
          modelDevelopers: [],
          modelFamilies: [],
          models: [],
          projects: opts.projects ?? [],
          repositories: opts.repositories ?? [],
          recoveryOnly: false,
          paths: [],
          tools: [],
          errorCodes: [],
        },
        enforcement: 'recommended' as const,
        checksum: guidanceBodyDigest(bodyMarkdown),
        source: 'console' as const,
        changeSummary: 'Initial',
        createdByUserId: 'u1',
        createdAt: 100,
      },
    }
  }

  const actorObj = {
    actorId: 'app_test',
    serviceAppId: 'app_test',
    operatorId: 'u1',
    operatorName: 'Operator',
  }

  beforeEach(() => {
    repository.retrieveById.mockReset()
    repository.promote.mockReset()
    repository.revisions.mockReset()
    repository.resolveRepositoryId.mockReset().mockResolvedValue(null)
    repository.briefSnapshotForExecution.mockReset().mockResolvedValue(null)
    repository.entriesForRevisionIds.mockReset().mockResolvedValue([])
    resolveForProject.mockReset().mockResolvedValue({ data: [], error: null })
    delivery.retrieveExecution.mockReset()
  })

  it('rejects non-empty projects or repositories on system scope during draft and patchApplicability', async () => {
    repository.retrieveExact.mockResolvedValueOnce({
      ...publishedEntry({
        id: 'gdnc_sys',
        slug: 'sys/rule',
        scopeType: 'system',
        scopeId: null,
      }).artifact,
    })

    const draftErr = await service.draft(
      'org_a',
      'sys/rule',
      { scopeType: 'system', scopeId: null },
      {
        bodyMarkdown: '# sys',
        card: { summary: 's', rules: [] },
        applicability: {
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
        },
        enforcement: 'recommended',
        changeSummary: 'bad',
      },
      actorObj
    )
    expect(draftErr).toMatchObject({ code: 'projects/guidance-scope-invalid' })
    expect(repository.draft).not.toHaveBeenCalled()

    const sysEntry = publishedEntry({
      id: 'gdnc_sys',
      slug: 'sys/rule',
      scopeType: 'system',
      scopeId: null,
    })
    repository.retrieveById.mockResolvedValueOnce(sysEntry.artifact)
    repository.revisions.mockResolvedValueOnce([sysEntry.revision])

    const patchErr = await service.patchApplicability(
      'org_a',
      'gdnc_sys',
      { repositories: ['repo_1'] },
      actorObj
    )
    expect(patchErr).toMatchObject({ code: 'projects/guidance-scope-invalid' })
  })

  it('resolves Scenario A shared rules across 4 projects and resolves repositories by normalized URL', async () => {
    const r1 = publishedEntry({
      id: 'g_r1',
      slug: 'rules/rule-one',
      projects: ['prj_1', 'prj_2'],
      revision: 2,
    })
    const r2 = publishedEntry({
      id: 'g_r2',
      slug: 'rules/rule-two',
      projects: ['prj_2', 'prj_3'],
    })
    const repoRule = publishedEntry({
      id: 'g_repo',
      slug: 'rules/repo-specific',
      repositories: ['repo_42'],
    })
    repository.published.mockResolvedValue([r1, r2, repoRule])
    repository.resolveRepositoryId.mockImplementation(async (_t, ref) =>
      ref === 'https://github.com/Acme/App.git' ? 'repo_42' : null
    )

    const resolveSlugs = async (projectId: string, repositoryRef?: string) => {
      const res = await resolveOk(
        'org_a',
        guidanceResolveInputSchema.parse({
          projectId,
          ...(repositoryRef ? { repository: repositoryRef } : {}),
        })
      )
      return res.recommended.map((item) => item.slug).sort()
    }

    expect(await resolveSlugs('prj_1')).toEqual(['rules/rule-one'])
    expect(await resolveSlugs('prj_2')).toEqual([
      'rules/rule-one',
      'rules/rule-two',
    ])
    expect(await resolveSlugs('prj_3')).toEqual(['rules/rule-two'])
    expect(await resolveSlugs('prj_4')).toEqual([])
    expect(
      await resolveSlugs('prj_4', 'https://github.com/Acme/App.git')
    ).toEqual(['rules/repo-specific'])

    const detail = await resolveOk(
      'org_a',
      guidanceResolveInputSchema.parse({ projectId: 'prj_1' })
    )
    expect(detail.recommended[0]?.source).toEqual({
      scope: 'organization',
      shared: true,
      revision: 2,
    })
  })

  it('promotes a mirrored project artifact to an organization draft and catches slug collisions', async () => {
    const mirrorEntry = publishedEntry({
      id: 'gdnc_mirror',
      slug: 'mirror/.agents/rules/ts',
      scopeType: 'project',
      scopeId: 'prj_1',
      bodyMarkdown: '# TS rules\nUse strict mode.',
    })
    mirrorEntry.artifact.sourceMode = 'mirrored' as never
    mirrorEntry.artifact.status = 'draft' as never
    mirrorEntry.artifact.stableRevisionId = null as never

    repository.retrieveById.mockResolvedValue(mirrorEntry.artifact)
    repository.revisions.mockResolvedValue([mirrorEntry.revision])
    repository.retrieveExact.mockResolvedValueOnce(null)
    repository.promote.mockResolvedValueOnce({
      artifact: {
        ...mirrorEntry.artifact,
        id: 'gdnc_promoted',
        slug: '.agents/rules/ts',
        scopeType: 'organization',
        scopeId: 'org_a',
        scopeKey: 'organization:org_a',
        sourceMode: 'projects',
      },
      revision: {
        ...mirrorEntry.revision,
        id: 'rev_promoted_1',
        guidanceId: 'gdnc_promoted',
        applicability: {
          ...mirrorEntry.revision.applicability,
          projects: ['prj_1'],
        },
      },
    })

    const promoted = await service.promote('org_a', 'gdnc_mirror', actorObj)
    expect('code' in promoted).toBe(false)
    expect(repository.promote).toHaveBeenCalledWith(
      expect.objectContaining({
        targetArtifact: expect.objectContaining({
          slug: '.agents/rules/ts',
          scopeType: 'organization',
          scopeId: 'org_a',
          sourceMode: 'projects',
        }),
        revision: expect.objectContaining({
          bodyMarkdown: '# TS rules\nUse strict mode.',
          applicability: expect.objectContaining({
            projects: ['prj_1'],
          }),
        }),
      })
    )

    // Existing slug collision returns 409 projects/guidance-slug-taken
    repository.retrieveExact.mockResolvedValueOnce(
      publishedEntry({ id: 'gdnc_existing', slug: '.agents/rules/ts' }).artifact
    )
    const taken = await service.promote('org_a', 'gdnc_mirror', actorObj)
    expect(taken).toMatchObject({
      code: 'projects/guidance-slug-taken',
      httpStatus: 409,
      message:
        'A shared rule named .agents/rules/ts already exists. Open it and add this Project to it instead.',
    })
  })

  it('patchApplicability drafts a new revision updating projects without changing bodyMarkdown', async () => {
    const existing = publishedEntry({
      id: 'gdnc_org',
      slug: 'rules/org-shared',
      projects: ['prj_1'],
      bodyMarkdown: '# Preserve body\nKeep content identical.',
    })
    repository.retrieveById.mockResolvedValueOnce(existing.artifact)
    repository.revisions.mockResolvedValueOnce([existing.revision])
    repository.draft.mockResolvedValueOnce({
      drift: false,
      revision: {
        ...existing.revision,
        id: 'rev_2',
        revision: 2,
        applicability: {
          ...existing.revision.applicability,
          projects: ['prj_1', 'prj_2'],
        },
      },
    })

    const res = await service.patchApplicability(
      'org_a',
      'gdnc_org',
      { projects: ['prj_1', 'prj_2'], changeSummary: 'Add prj_2' },
      actorObj
    )
    expect('code' in res).toBe(false)
    expect(repository.draft).toHaveBeenCalledWith(
      'gdnc_org',
      expect.objectContaining({
        bodyMarkdown: '# Preserve body\nKeep content identical.',
        applicability: expect.objectContaining({
          projects: ['prj_1', 'prj_2'],
        }),
        changeSummary: 'Add prj_2',
      }),
      actorObj,
      'console'
    )
  })

  it('keeps the running Brief guidance snapshot after rule assignments change (D13)', async () => {
    const ruleOldRev1 = publishedEntry({
      id: 'g_old',
      slug: 'rules/old-rule',
      revision: 1,
      revisionId: 'rev_old_1',
      projects: ['prj_1'],
      bodyMarkdown: '# Old rule pinned content',
    })
    const ruleNew = publishedEntry({
      id: 'g_new',
      slug: 'rules/new-rule',
      revision: 1,
      revisionId: 'rev_new_1',
      projects: ['prj_1'],
      bodyMarkdown: '# New rule added after Brief creation',
    })
    // Current live state after assignment changed: old-rule removed from prj_1, new-rule added
    repository.published.mockResolvedValue([ruleNew])

    // Running Execution belongs to a Brief created before the assignment change
    delivery.retrieveExecution.mockResolvedValue({
      error: null,
      data: {
        id: 'agex_running',
        runId: 'run_1',
        harnessKey: 'codex',
        role: 'worker',
        parentExecutionId: null,
        rawModelIdentifier: null,
        modelKey: null,
      },
    })
    delivery.getCompactRunContext.mockResolvedValue({
      error: null,
      data: {
        run: { executionPattern: 'direct' },
        taskCounts: { total: 1 },
        executions: [{ id: 'agex_running' }],
        trackingHealth: { requirements: [] },
      },
    })
    repository.briefSnapshotForExecution.mockResolvedValueOnce({
      guidance: [
        { slug: 'rules/old-rule', revisionId: 'rev_old_1', kind: 'rule' },
      ],
    })
    repository.entriesForRevisionIds.mockResolvedValueOnce([ruleOldRev1])

    const runningRes = await resolveOk(
      'org_a',
      guidanceResolveInputSchema.parse({
        executionId: 'agex_running',
        projectId: 'prj_1',
      })
    )
    expect(runningRes.recommended.map((g) => g.slug)).toEqual([
      'rules/old-rule',
    ])
    expect(runningRes.recommended[0]?.source).toMatchObject({ revision: 1 })

    // Meanwhile a fresh resolve without an existing Brief snapshot sees the new assignment
    const freshRes = await resolveOk(
      'org_a',
      guidanceResolveInputSchema.parse({ projectId: 'prj_1' })
    )
    expect(freshRes.recommended.map((g) => g.slug)).toEqual(['rules/new-rule'])
  })

  it('applies guidance.ruleSizeWarning preference threshold to large flag and computes total stats (D19)', async () => {
    const sixLineBody = 'l1\nl2\nl3\nl4\nl5\nl6'
    const rule = publishedEntry({
      id: 'g_size',
      slug: 'rules/sized',
      projects: ['prj_1'],
      bodyMarkdown: sixLineBody,
    })
    repository.published.mockResolvedValue([rule])
    resolveForProject.mockResolvedValueOnce({
      data: [{ key: 'guidance.ruleSizeWarning', value: 5 }],
      error: null,
    })

    const warned = await resolveOk(
      'org_a',
      guidanceResolveInputSchema.parse({ projectId: 'prj_1' })
    )
    expect(warned.recommended[0]?.large).toBe(true)
    expect(warned.recommended[0]?.stats).toEqual({
      lines: 6,
      bytes: Buffer.byteLength(sixLineBody, 'utf8'),
      tokensEstimate: Math.ceil(Buffer.byteLength(sixLineBody, 'utf8') / 4),
    })
    expect(warned.stats).toEqual(warned.recommended[0]?.stats)

    resolveForProject.mockResolvedValueOnce({
      data: [{ key: 'guidance.ruleSizeWarning', value: 10 }],
      error: null,
    })
    const ok = await resolveOk(
      'org_a',
      guidanceResolveInputSchema.parse({ projectId: 'prj_1' })
    )
    expect(ok.recommended[0]?.large).toBe(false)
  })
})
