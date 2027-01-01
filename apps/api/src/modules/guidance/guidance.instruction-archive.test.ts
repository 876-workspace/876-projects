import { isProjectsError } from '../../http/errors.js'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import {
  guidanceResolveInputSchema,
  type GuidanceArtifact,
} from '@876/projects/guidance'

const mocks = vi.hoisted(() => ({
  projectFindFirst: vi.fn(),
  repositoryFindFirst: vi.fn(),
  repositoryFindMany: vi.fn(),
  projectRepositoryFindMany: vi.fn(),
}))

vi.mock('../../db/index.js', () => ({
  prisma: {
    project: { findFirst: mocks.projectFindFirst },
    repository: {
      findFirst: mocks.repositoryFindFirst,
      findMany: mocks.repositoryFindMany,
    },
    projectRepository: { findMany: mocks.projectRepositoryFindMany },
  },
}))

const repository = vi.hoisted(() => ({
  retrieveExact: vi.fn(),
  create: vi.fn(),
  draft: vi.fn(),
  updateSource: vi.fn(),
  projectBelongsToTenant: vi.fn(),
  resolveProjectId: vi.fn(),
  serviceActor: vi.fn().mockImplementation((actorId: string) => ({
    actorId,
    serviceAppId: actorId,
    operatorId: null,
    operatorName: actorId,
  })),
  published: vi.fn(),
  publishedVersion: vi.fn().mockResolvedValue(0),
  release: vi.fn(),
  list: vi.fn(),
  candidates: vi.fn(),
  retrieveRevision: vi.fn(),
  wasPublished: vi.fn(),
  retrievePlatform: vi.fn(),
  revisions: vi.fn(),
  leadTeamId: vi.fn().mockResolvedValue(null),
  issueTeamId: vi.fn().mockResolvedValue(null),
}))

vi.mock('./guidance.repository.js', () => repository)

vi.mock('../delivery/index.js', () => ({
  resolveEnabledTenant: vi.fn().mockResolvedValue({
    data: { id: 'ten_main' },
    error: null,
  }),
  retrieveExecution: vi.fn(),
  getCompactRunContext: vi.fn(),
  listReportsByExecution: vi.fn(),
}))

const agentPreferences = vi.hoisted(() =>
  vi.fn().mockResolvedValue({ data: [], error: null })
)
vi.mock('../preferences/index.js', () => ({
  agentPreferences,
  resolveForProject: async () => ({ data: [], error: null }),
}))
vi.mock('../harness-sessions/index.js', () => ({ retrieveSession: vi.fn() }))

const {
  archiveInstructions,
  instructionMirrorSlug,
  instructionKind,
  normalizeRemoteUrl,
  extractCardSummary,
} = await import('./guidance.instruction-archive.js')

const service = await import('./guidance.service.js')

async function resolveOk(...args: Parameters<typeof service.resolve>) {
  const result = await service.resolve(...args)
  if (isProjectsError(result))
    throw new Error(`resolve failed: ${result.code} ${result.message}`)
  return result
}

const makeArtifact = (
  slug: string,
  overrides: Partial<GuidanceArtifact> = {}
): GuidanceArtifact => ({
  id: `gdnc_${slug.replace(/[^a-z0-9]/g, '_')}`,
  slug,
  name: slug,
  description: `Mirrored from ${slug}`,
  kind: 'core',
  ownerType: 'organization',
  ownerId: 'org_1',
  scopeType: 'project',
  scopeId: 'prj_1',
  organizationId: 'org_1',
  scopeKey: 'project:prj_1',
  locked: false,
  sourceMode: 'mirrored',
  sourceRepositoryId: 'repo_1',
  sourcePath: slug,
  sourceRevision: 'rev_1234567',
  sourceChecksum: createHash('sha256').update('old content').digest('hex'),
  sourceSyncedAt: 1234567890,
  protected: false,
  status: 'draft',
  managedBy: 'console',
  stableRevisionId: null,
  canaryRevisionId: null,
  createdAt: 1234567890,
  updatedAt: 1234567890,
  ...overrides,
})

describe('guidance instruction archive helpers', () => {
  it('normalizes remote URLs across protocols, users, and cases', () => {
    expect(normalizeRemoteUrl('git@github.com:Org/Repo.git')).toBe(
      'github.com/Org/Repo'
    )
    expect(normalizeRemoteUrl('https://github.com/Org/Repo')).toBe(
      'github.com/Org/Repo'
    )
    expect(normalizeRemoteUrl('ssh://git@GitHub.com/Org/Repo.git')).toBe(
      'github.com/Org/Repo'
    )
  })

  it('generates mirrored slugs according to step 1 specification', () => {
    expect(instructionMirrorSlug('AGENTS.md')).toBe('mirror/agents')
    expect(instructionMirrorSlug('.agents/rules/api/index.md')).toBe(
      'mirror/.agents/rules/api/index'
    )
    expect(instructionMirrorSlug('.agents/skills/delegation/SKILL.md')).toBe(
      'mirror/.agents/skills/delegation/skill'
    )
  })

  it('determines guidance kind correctly', () => {
    expect(instructionKind('AGENTS.md')).toBe('core')
    expect(instructionKind('CLAUDE.md')).toBe('core')
    expect(instructionKind('GEMINI.md')).toBe('core')
    expect(instructionKind('sub/dir/AGENTS.md')).toBe('core')
    expect(instructionKind('.agents/rules/api/index.md')).toBe('rule')
    expect(instructionKind('.agents/skills/git-workflow/SKILL.md')).toBe(
      'skill'
    )
  })

  it('extracts card summary within 100 words of first paragraph', () => {
    const summary = extractCardSummary(
      '# Charter\n\nFirst paragraph text with information.',
      'fallback'
    )
    expect(summary).toBe('# Charter')
  })
})

describe('guidance instruction archive API', () => {
  const actor = repository.serviceActor('instruction-archive')

  beforeEach(() => {
    vi.clearAllMocks()
    mocks.projectFindFirst.mockResolvedValue({ id: 'prj_1' })
    mocks.repositoryFindFirst.mockResolvedValue({ id: 'repo_1' })
    mocks.repositoryFindMany.mockResolvedValue([])
    mocks.projectRepositoryFindMany.mockResolvedValue([
      { repositoryId: 'repo_1' },
    ])
    repository.projectBelongsToTenant.mockResolvedValue(true)
    repository.resolveProjectId.mockImplementation(
      async (_tenantId: string, ref: string) => ref
    )
  })

  it('creates three artifacts (core, rule, skill) as drafts on first run', async () => {
    repository.retrieveExact.mockResolvedValue(null)
    repository.create.mockImplementation(async (input: unknown) => ({
      id: 'gdnc_new',
      ...(input as Record<string, unknown>),
      status: 'draft',
      stableRevisionId: null,
      canaryRevisionId: null,
    }))
    repository.draft.mockResolvedValue({
      drift: false,
      revision: { id: 'gdrv_new' },
    })

    const files = [
      { path: 'AGENTS.md', content: '# AGENTS\nCharter content.' },
      {
        path: '.agents/rules/api/index.md',
        content: '# API Rules\nFollow API rules.',
      },
      {
        path: '.agents/skills/delegation/SKILL.md',
        content: '# Skill\nDelegation skill.',
      },
    ]

    const result = await archiveInstructions(
      'org_1',
      'prj_1',
      {
        revision: '1234567890abcdef',
        files,
      },
      actor
    )

    expect(result).toEqual({
      archived: 3,
      updated: 0,
      unchanged: 0,
      skipped: [],
    })

    expect(repository.create).toHaveBeenCalledTimes(3)
    const [c1, c2, c3] = repository.create.mock.calls
    expect(c1![0]).toMatchObject({
      slug: 'mirror/agents',
      kind: 'core',
      sourceMode: 'mirrored',
      scopeType: 'project',
      scopeId: 'prj_1',
    })
    expect(c2![0]).toMatchObject({
      slug: 'mirror/.agents/rules/api/index',
      kind: 'rule',
      sourceMode: 'mirrored',
    })
    expect(c3![0]).toMatchObject({
      slug: 'mirror/.agents/skills/delegation/skill',
      kind: 'skill',
      sourceMode: 'mirrored',
    })
    expect(repository.draft).toHaveBeenCalledTimes(3)
  })

  it('updates changed files and leaves unchanged files on second run', async () => {
    const agentsContent = '# AGENTS\nSame content.'
    const agentsChecksum = createHash('sha256')
      .update(agentsContent, 'utf8')
      .digest('hex')

    const ruleContent = '# API Rules\nSame content.'
    const ruleChecksum = createHash('sha256')
      .update(ruleContent, 'utf8')
      .digest('hex')

    const skillOldContent = '# Skill\nOld skill.'
    const skillOldChecksum = createHash('sha256')
      .update(skillOldContent, 'utf8')
      .digest('hex')

    const agentsArt = makeArtifact('mirror/agents', {
      sourceChecksum: agentsChecksum,
      status: 'draft',
    })
    const ruleArt = makeArtifact('mirror/.agents/rules/api/index', {
      sourceChecksum: ruleChecksum,
      status: 'draft',
    })
    const skillArt = makeArtifact('mirror/.agents/skills/delegation/skill', {
      sourceChecksum: skillOldChecksum,
      status: 'draft',
    })

    repository.retrieveExact.mockImplementation(
      async (_org: string, slug: string) => {
        if (slug === 'mirror/agents') return agentsArt
        if (slug === 'mirror/.agents/rules/api/index') return ruleArt
        if (slug === 'mirror/.agents/skills/delegation/skill') return skillArt
        return null
      }
    )

    const result = await archiveInstructions(
      'org_1',
      'prj_1',
      {
        revision: '2234567890abcdef',
        files: [
          { path: 'AGENTS.md', content: agentsContent },
          { path: '.agents/rules/api/index.md', content: ruleContent },
          {
            path: '.agents/skills/delegation/SKILL.md',
            content: '# Skill\nNew skill content!',
          },
        ],
      },
      actor
    )

    expect(result).toEqual({
      archived: 0,
      updated: 1,
      unchanged: 2,
      skipped: [],
    })

    expect(repository.create).not.toHaveBeenCalled()
    expect(repository.draft).toHaveBeenCalledTimes(1)
    expect(repository.updateSource).toHaveBeenCalledTimes(3)
  })

  it('skips empty files with reason empty', async () => {
    const result = await archiveInstructions(
      'org_1',
      'prj_1',
      {
        revision: '1234567890abcdef',
        files: [{ path: 'EMPTY.md', content: '   \n  \n' }],
      },
      actor
    )

    expect(result).toEqual({
      archived: 0,
      updated: 0,
      unchanged: 0,
      skipped: [{ path: 'EMPTY.md', reason: 'empty' }],
    })
  })

  it('refuses a project outside the tenant', async () => {
    repository.projectBelongsToTenant.mockResolvedValue(false)

    const result = await archiveInstructions(
      'org_1',
      'prj_outside',
      {
        revision: '1234567890abcdef',
        files: [{ path: 'AGENTS.md', content: '# Charter' }],
      },
      actor
    )

    expect(result).toMatchObject({
      code: 'projects/guidance-scope-invalid',
      httpStatus: 422,
    })
  })

  it('refuses to release a mirrored artifact with projects/guidance-mirrored-not-publishable', async () => {
    const mirroredArtifact = makeArtifact('mirror/agents', {
      sourceMode: 'mirrored',
      status: 'draft',
    })
    repository.retrieveExact.mockResolvedValue(mirroredArtifact)

    const result = await service.release(
      'org_1',
      'mirror/agents',
      { scopeType: 'project', scopeId: 'prj_1' },
      {
        action: 'publish-canary',
        revisionId: 'gdrv_1',
        expectedRevisionId: null,
      },
      actor
    )

    expect(result).toMatchObject({
      code: 'projects/guidance-mirrored-not-publishable',
      httpStatus: 409,
      message:
        'Mirrored repository instructions are archived, not delivered; the repository files are the source.',
    })
    expect(repository.release).not.toHaveBeenCalled()
  })

  it('resolver regression: resolve for the project returns none of the mirrored slugs', async () => {
    // repository.published returns only published artifacts
    // Since mirrored artifacts are stored as drafts, published() never includes them
    const coreArtifact = makeArtifact('projects-core', {
      sourceMode: 'projects',
      status: 'published',
      scopeType: 'system',
      scopeId: null,
      stableRevisionId: 'rev_core',
    })

    repository.published.mockResolvedValue([
      {
        artifact: coreArtifact,
        revision: {
          id: 'rev_core',
          guidanceId: coreArtifact.id,
          revision: 1,
          bodyMarkdown: 'Core rules',
          card: { summary: 'Core', rules: [] },
          applicability: {
            workIntents: [],
            roles: [],
            executionPatterns: [],
            harnesses: [],
            modelDevelopers: [],
            modelFamilies: [],
            models: [],
            recoveryOnly: false,
            paths: [],
            tools: [],
            errorCodes: [],
          },
          enforcement: 'mandatory',
          checksum: 'sha256:core',
          source: 'seed',
          createdByUserId: null,
          createdAt: 1000,
        },
      },
    ])

    const resolved = await resolveOk(
      'org_1',
      guidanceResolveInputSchema.parse({
        projectId: 'prj_1',
        workIntent: 'implementation',
      })
    )

    const allResolvedSlugs = [
      ...resolved.required.map((g) => g.slug),
      ...resolved.recommended.map((g) => g.slug),
      ...resolved.optional.map((g) => g.slug),
    ]

    expect(allResolvedSlugs).not.toContain('mirror/agents')
    expect(allResolvedSlugs).not.toContain('mirror/.agents/rules/api/index')
    expect(allResolvedSlugs).not.toContain(
      'mirror/.agents/skills/delegation/skill'
    )
    expect(allResolvedSlugs.some((s) => s.startsWith('mirror/'))).toBe(false)
  })

  it('normalizes git remote URLs consistently across HTTPS, SSH, .git suffix, and trailing slashes', () => {
    expect(normalizeRemoteUrl('https://github.com/Acme/Repo.git')).toBe(
      'github.com/Acme/Repo'
    )
    expect(normalizeRemoteUrl('HTTPS://GITHUB.COM/Acme/Repo.git/')).toBe(
      'github.com/Acme/Repo'
    )
    expect(normalizeRemoteUrl('git@GitHub.com:Acme/Repo.git')).toBe(
      'github.com/Acme/Repo'
    )
    expect(normalizeRemoteUrl('ssh://git@GitHub.com/Acme/Repo/')).toBe(
      'github.com/Acme/Repo'
    )
  })
})
