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
  teamBelongsToTenant: vi.fn(),
  leadTeamId: vi.fn(),
  issueTeamId: vi.fn(),
}))
vi.mock('./guidance.repository.js', () => repository)
const delivery = vi.hoisted(() => ({
  getCompactRunContext: vi.fn(),
}))
vi.mock('../delivery/index.js', () => ({
  resolveEnabledTenant: async () => ({ data: { id: 'ten_a' }, error: null }),
  retrieveExecution: vi.fn(),
  getCompactRunContext: delivery.getCompactRunContext,
  listReportsByExecution: vi.fn(),
}))
const agentPreferences = vi.hoisted(() => vi.fn())
vi.mock('../preferences/index.js', () => ({ agentPreferences }))
vi.mock('../harness-sessions/index.js', () => ({ retrieveSession: vi.fn() }))

const service = await import('./guidance.service.js')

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
    repository.projectBelongsToTenant.mockResolvedValue(false)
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
    await service.resolve(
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
    agentPreferences.mockResolvedValue([entry])
    const result = await service.resolve(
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
    service.resolve(
      'org_a',
      guidanceResolveInputSchema.parse({
        projectId: 'prj_1',
        runId: 'run_1',
        boundary,
      })
    )
  beforeEach(() => {
    repository.published.mockResolvedValue([])
    agentPreferences.mockResolvedValue([])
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
        'Documentation is still open. Run docs_check with your changed paths and resolve each requirement before you finish.',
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

  it('drafts seed artifacts including troubleshooting without auto-publishing non-cards', async () => {
    repository.retrievePlatform.mockImplementation(async (slug: string) => ({
      id: `art_${slug}`,
      slug,
      scopeType: 'system',
      canaryRevisionId: null,
      stableRevisionId: null,
    }))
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
          slug: 'projects/troubleshooting/route-suspended',
          state: 'drafted',
        }),
        expect.objectContaining({
          slug: 'projects/troubleshooting/delegate-environment',
          state: 'drafted',
        }),
      ])
    )
    const releaseCalls = repository.release.mock.calls
    for (const [guidanceId] of releaseCalls) {
      expect(guidanceId).toMatch(/projects\/cards\//)
      expect(guidanceId).not.toMatch(/projects\/troubleshooting\//)
    }
  })
})
