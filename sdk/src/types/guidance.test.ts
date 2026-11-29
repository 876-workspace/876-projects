import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import {
  computeGuidanceStats,
  guidanceApplicabilitySchema,
  guidanceArtifactInputSchema,
  guidanceArtifactSchema,
  guidancePatchApplicabilityInputSchema,
  guidanceRevisionSchema,
  guidanceResolveInputSchema,
  guidanceRevisionInputSchema,
  guidanceScopeKey,
  resolvedGuidanceSchema,
  type GuidanceArtifactInput,
  type GuidanceRevisionInput,
} from './guidance.js'
import { guidanceRevisionFingerprint } from '../guidance/digest.js'

function createArtifactInput(
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    slug: 'rules/api-contracts',
    name: 'API Contracts',
    description: 'Validate request and response payloads at boundaries.',
    kind: 'rule',
    ...overrides,
  }
}

function createRevisionInput(
  overrides: Partial<GuidanceRevisionInput> = {}
): Record<string, unknown> {
  return {
    bodyMarkdown: '# API Contracts\n\nAlways validate inputs with Zod.',
    card: {
      summary: 'Validate request and response payloads at boundaries.',
      rules: ['Use Zod schemas for every route boundary.'],
    },
    applicability: {
      workIntents: [],
      roles: [],
      executionPatterns: [],
      harnesses: [],
      recoveryOnly: false,
      paths: [],
    },
    enforcement: 'recommended',
    changeSummary: 'Initial revision',
    ...overrides,
  }
}

describe('guidanceArtifactInputSchema', () => {
  it('parses a system artifact with defaults for ownerType, locked, and sourceMode', () => {
    const input = createArtifactInput()

    const parsed = guidanceArtifactInputSchema.parse(input)

    expect(parsed).toEqual({
      slug: 'rules/api-contracts',
      name: 'API Contracts',
      description: 'Validate request and response payloads at boundaries.',
      kind: 'rule',
      ownerType: 'system',
      ownerId: null,
      scopeType: 'system',
      scopeId: null,
      organizationId: null,
      locked: false,
      sourceMode: 'projects',
      sourceRepositoryId: null,
      sourcePath: null,
      sourceRevision: null,
      sourceChecksum: null,
      sourceSyncedAt: null,
      protected: false,
    } satisfies GuidanceArtifactInput)
  })

  it('parses a project-scoped skill artifact owned by an organization', () => {
    const input = createArtifactInput({
      slug: 'skills/deployment',
      kind: 'skill',
      ownerType: 'organization',
      ownerId: 'org_1',
      scopeType: 'project',
      scopeId: 'prj_1',
      organizationId: 'org_1',
      locked: true,
      sourceMode: 'repository',
      sourceRepositoryId: 'repo_1',
      sourcePath: '.agents/skills/deployment/SKILL.md',
      sourceRevision: 'abc1234',
      sourceChecksum: 'sha256:deadbeef',
      sourceSyncedAt: 1730000000,
    })

    const parsed = guidanceArtifactInputSchema.parse(input)

    expect(parsed).toEqual({
      slug: 'skills/deployment',
      name: 'API Contracts',
      description: 'Validate request and response payloads at boundaries.',
      kind: 'skill',
      ownerType: 'organization',
      ownerId: 'org_1',
      scopeType: 'project',
      scopeId: 'prj_1',
      organizationId: 'org_1',
      locked: true,
      sourceMode: 'repository',
      sourceRepositoryId: 'repo_1',
      sourcePath: '.agents/skills/deployment/SKILL.md',
      sourceRevision: 'abc1234',
      sourceChecksum: 'sha256:deadbeef',
      sourceSyncedAt: 1730000000,
      protected: false,
    })
  })

  it('parses a team-scoped artifact when scopeId and organizationId are present', () => {
    const input = createArtifactInput({
      ownerType: 'organization',
      ownerId: 'org_1',
      scopeType: 'team',
      scopeId: 'team_1',
      organizationId: 'org_1',
    })

    const result = guidanceArtifactInputSchema.safeParse(input)

    expect(result.success).toBe(true)
  })

  it('parses an organization default artifact when scopeId and organizationId are null', () => {
    const input = createArtifactInput({
      kind: 'preference',
      scopeType: 'organization',
      scopeId: null,
      organizationId: null,
    })

    const result = guidanceArtifactInputSchema.safeParse(input)

    expect(result.success).toBe(true)
  })

  it('parses an organization-scoped artifact when organizationId matches scopeId', () => {
    const input = createArtifactInput({
      ownerType: 'organization',
      ownerId: 'org_1',
      scopeType: 'organization',
      scopeId: 'org_1',
      organizationId: 'org_1',
    })

    const result = guidanceArtifactInputSchema.safeParse(input)

    expect(result.success).toBe(true)
  })

  it('rejects a project artifact without organizationId', () => {
    const input = createArtifactInput({
      scopeType: 'project',
      scopeId: 'prj_1',
      organizationId: null,
    })

    const result = guidanceArtifactInputSchema.safeParse(input)

    expect(result.success).toBe(false)
  })

  it('rejects a team artifact without scopeId', () => {
    const input = createArtifactInput({
      ownerType: 'organization',
      ownerId: 'org_1',
      scopeType: 'team',
      scopeId: null,
      organizationId: 'org_1',
    })

    const result = guidanceArtifactInputSchema.safeParse(input)

    expect(result.success).toBe(false)
  })

  it('rejects a system artifact with a non-null organizationId', () => {
    const input = createArtifactInput({
      scopeType: 'system',
      scopeId: null,
      organizationId: 'org_1',
    })

    const result = guidanceArtifactInputSchema.safeParse(input)

    expect(result.success).toBe(false)
  })

  it('rejects an organization artifact when scopeId and organizationId differ', () => {
    const input = createArtifactInput({
      ownerType: 'organization',
      ownerId: 'org_2',
      scopeType: 'organization',
      scopeId: 'org_1',
      organizationId: 'org_2',
    })

    const result = guidanceArtifactInputSchema.safeParse(input)

    expect(result.success).toBe(false)
  })

  it('rejects an organization-owned artifact when ownerId differs from organizationId', () => {
    const input = createArtifactInput({
      ownerType: 'organization',
      ownerId: 'org_2',
      scopeType: 'project',
      scopeId: 'prj_1',
      organizationId: 'org_1',
    })

    const result = guidanceArtifactInputSchema.safeParse(input)

    expect(result.success).toBe(false)
  })

  it('rejects a system-owned artifact when ownerId is non-null', () => {
    const input = createArtifactInput({
      ownerType: 'system',
      ownerId: 'org_1',
    })

    const result = guidanceArtifactInputSchema.safeParse(input)

    expect(result.success).toBe(false)
  })
})

describe('guidanceScopeKey', () => {
  it('formats a scoped key with scopeType and scopeId', () => {
    const key = guidanceScopeKey('team', 't1')

    expect(key).toBe('team:t1')
  })

  it('formats a wildcard key when scopeId is null', () => {
    const key = guidanceScopeKey('system', null)

    expect(key).toBe('system:*')
  })
})

describe('guidanceRevisionInputSchema', () => {
  it('accepts a revision body of 100000 bytes', () => {
    const input = createRevisionInput({
      bodyMarkdown: 'a'.repeat(100000),
    })

    const result = guidanceRevisionInputSchema.safeParse(input)

    expect(result.success).toBe(true)
  })

  it('rejects a revision body of 140000 bytes', () => {
    const input = createRevisionInput({
      bodyMarkdown: 'a'.repeat(140000),
    })

    const result = guidanceRevisionInputSchema.safeParse(input)

    expect(result.success).toBe(false)
  })
})

describe('guidanceApplicabilitySchema', () => {
  it('defaults paths to an empty array when omitted', () => {
    const parsed = guidanceApplicabilitySchema.parse({})

    expect(parsed.paths).toEqual([])
  })

  it('accepts valid workspace glob paths', () => {
    const parsed = guidanceApplicabilitySchema.parse({
      paths: ['apps/api/**/*.ts', 'sdk/src/**/*.ts'],
    })

    expect(parsed.paths).toEqual(['apps/api/**/*.ts', 'sdk/src/**/*.ts'])
  })
})

describe('guidanceResolveInputSchema and resolvedGuidanceSchema', () => {
  it('accepts optional paths and teamIds in guidanceResolveInputSchema', () => {
    const parsed = guidanceResolveInputSchema.parse({
      paths: ['apps/api/src/index.ts'],
      teamIds: ['team_1', 'team_2'],
    })

    expect(parsed.paths).toEqual(['apps/api/src/index.ts'])
    expect(parsed.teamIds).toEqual(['team_1', 'team_2'])
  })

  it('applies defaults for description, locked, sourceMode, and sourcePath on resolvedGuidanceSchema', () => {
    const parsed = resolvedGuidanceSchema.parse({
      slug: 'rules/api-contracts',
      name: 'API Contracts',
      kind: 'skill',
      guidanceId: 'gdnc_1',
      revisionId: 'gdrv_1',
      revision: 1,
      digest: 'sha256:0000',
      enforcement: 'recommended',
      card: { summary: 'Validate boundaries.', rules: [] },
      scopeType: 'team',
      scopeId: 'team_1',
      trustTier: 'team',
      fetchWith: 'guidance_get',
    })

    expect(parsed.description).toBe('')
    expect(parsed.locked).toBe(false)
    expect(parsed.sourceMode).toBe('projects')
    expect(parsed.sourcePath).toBeNull()
  })
})

describe('guidance response contract (PROJ-174)', () => {
  const artifact = {
    id: 'gdnc_1',
    slug: 'projects/workflows',
    name: 'Workflows',
    description: '',
    kind: 'guide',
    ownerType: 'system',
    ownerId: null,
    scopeType: 'system',
    scopeId: null,
    organizationId: null,
    scopeKey: 'system:*',
    locked: false,
    sourceMode: 'projects',
    sourceRepositoryId: null,
    sourcePath: null,
    sourceChecksum: null,
    sourceSyncedAt: null,
    protected: false,
    status: 'published',
    managedBy: 'seed',
    stableRevisionId: 'gdrv_1',
    canaryRevisionId: null,
    createdAt: 1,
    updatedAt: 1,
  }
  const revision = {
    id: 'gdrv_1',
    guidanceId: 'gdnc_1',
    revision: 1,
    checksum: `sha256:${'a'.repeat(64)}`,
    source: 'seed',
    createdByUserId: null,
    createdAt: 1,
    bodyMarkdown: '# Workflows',
    card: { summary: 'Short.', rules: [] },
    applicability: {},
    enforcement: 'recommended',
    changeSummary: '',
  }

  it('tolerates fields a newer API adds to artifacts and revisions', () => {
    expect(
      guidanceArtifactSchema.safeParse({ ...artifact, futureField: 1 }).success
    ).toBe(true)
    expect(
      guidanceRevisionSchema.safeParse({
        ...revision,
        card: { summary: 'Short.', rules: [], futureCardField: true },
        applicability: { futureAxis: ['x'] },
        futureField: 1,
      }).success
    ).toBe(true)
  })

  it('accepts an old-shape pre-#99 artifact payload as well as a new-shape scoped payload', () => {
    const oldShapeArtifact = {
      id: 'gdnc_legacy',
      slug: 'projects/workflows',
      name: 'Workflows',
      description: '',
      kind: 'guide',
      ownerType: 'system',
      ownerId: null,
      scopeType: 'system',
      scopeId: null,
      protected: false,
      status: 'published',
      managedBy: 'seed',
      stableRevisionId: 'gdrv_1',
      canaryRevisionId: null,
      createdAt: 1,
      updatedAt: 1,
    }
    const parsedOld = guidanceArtifactSchema.safeParse(oldShapeArtifact)
    expect(parsedOld.success).toBe(true)
    if (parsedOld.success) {
      expect(parsedOld.data.scopeKey).toBe('system:*')
      expect(parsedOld.data.organizationId).toBeNull()
      expect(parsedOld.data.locked).toBe(false)
      expect(parsedOld.data.sourceMode).toBe('projects')
    }
  })

  it('types troubleshooting applicability on responses and defaults it to empty', () => {
    const parsed = guidanceRevisionSchema.parse({
      ...revision,
      applicability: {
        ...revision.applicability,
        tools: ['projects_write resource issue action create'],
        errorCodes: ['projects/invalid-request'],
      },
    })
    expect(parsed.applicability.tools).toEqual(['projects_write resource issue action create'])
    expect(parsed.applicability.errorCodes).toEqual([
      'projects/invalid-request',
    ])
    expect(guidanceRevisionSchema.parse(revision).applicability).toMatchObject({
      tools: [],
      errorCodes: [],
    })
  })

  it('still rejects structurally invalid responses', () => {
    expect(
      guidanceArtifactSchema.safeParse({ ...artifact, status: 'bogus' }).success
    ).toBe(false)
    expect(
      guidanceRevisionSchema.safeParse({ ...revision, checksum: 'nope' })
        .success
    ).toBe(false)
  })

  it('documents the root cause: a strict pre-#99 artifact schema rejects the scoped payload', () => {
    // Frozen copy of the pre-#99 response shape (commit cec0cb44): strict, with
    // no organizationId/scopeKey/locked/source* fields and no 'skill' kind.
    const legacy = z
      .object({
        id: z.string(),
        slug: z.string(),
        name: z.string(),
        description: z.string(),
        kind: z.enum([
          'core',
          'rule',
          'guide',
          'harness-guide',
          'reference',
          'template',
        ]),
        ownerType: z.literal('system'),
        ownerId: z.null(),
        scopeType: z.literal('system'),
        scopeId: z.null(),
        protected: z.boolean(),
        status: z.enum(['draft', 'published', 'retired']),
        managedBy: z.enum(['seed', 'console']),
        stableRevisionId: z.string().nullable(),
        canaryRevisionId: z.string().nullable(),
        createdAt: z.number(),
        updatedAt: z.number(),
      })
      .strict()
    const result = legacy.safeParse(artifact)
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]).toMatchObject({
      code: 'unrecognized_keys',
      keys: expect.arrayContaining(['organizationId', 'scopeKey', 'locked']),
    })
  })
})

describe('Phase 14a applicability, repository, and size stats schemas', () => {
  it('defaults applicability projects and repositories to [] and enforces limits', () => {
    const empty = guidanceApplicabilitySchema.parse({})
    expect(empty.projects).toEqual([])
    expect(empty.repositories).toEqual([])

    const max = Array.from({ length: 200 }, (_, i) => `prj_${i}`)
    expect(guidanceApplicabilitySchema.parse({ projects: max }).projects).toHaveLength(200)
    expect(
      guidanceApplicabilitySchema.safeParse({ projects: [...max, 'prj_200'] }).success
    ).toBe(false)
    expect(guidanceApplicabilitySchema.safeParse({ repositories: [''] }).success).toBe(
      false
    )
    expect(
      guidanceApplicabilitySchema.safeParse({ projects: ['a'.repeat(101)] }).success
    ).toBe(false)
  })

  it('parses repository filter on resolve input and patch applicability payloads', () => {
    expect(
      guidanceResolveInputSchema.parse({
        repository: 'https://github.com/acme/repo.git',
      }).repository
    ).toBe('https://github.com/acme/repo.git')

    expect(
      guidancePatchApplicabilityInputSchema.parse({
        projects: ['prj_1'],
        repositories: ['repo_1'],
        changeSummary: 'Narrow applicability',
      })
    ).toEqual({
      projects: ['prj_1'],
      repositories: ['repo_1'],
      changeSummary: 'Narrow applicability',
    })
  })

  it('computes D19 guidance stats and includes non-empty target scopes in revision fingerprint', () => {
    expect(computeGuidanceStats('')).toEqual({
      lines: 0,
      bytes: 0,
      tokensEstimate: 0,
    })
    expect(computeGuidanceStats('hello')).toEqual({
      lines: 1,
      bytes: 5,
      tokensEstimate: 2,
    })
    expect(computeGuidanceStats('line 1\né')).toEqual({
      lines: 2,
      bytes: 9,
      tokensEstimate: 3,
    })

    const parsedRev = guidanceRevisionSchema.parse({
      id: 'rev_1',
      guidanceId: 'gdnc_1',
      revision: 1,
      bodyMarkdown: 'hello',
      card: { summary: 'S', rules: [] },
      applicability: {},
      enforcement: 'recommended',
      checksum: `sha256:${'a'.repeat(64)}`,
      source: 'console',
      changeSummary: 'Initial revision',
      createdByUserId: null,
      createdAt: 1,
      stats: { lines: 1, bytes: 5, tokensEstimate: 2 },
    })
    expect(parsedRev.stats).toEqual({ lines: 1, bytes: 5, tokensEstimate: 2 })

    const baseRev = createRevisionInput() as GuidanceRevisionInput
    const baseApp = guidanceApplicabilitySchema.parse({})
    expect(
      guidanceRevisionFingerprint({ ...baseRev, applicability: baseApp })
    ).toBe(
      guidanceRevisionFingerprint({
        ...baseRev,
        applicability: { ...baseApp, projects: [], repositories: [] },
      })
    )
    expect(
      guidanceRevisionFingerprint({
        ...baseRev,
        applicability: { ...baseApp, projects: ['prj_1'] },
      })
    ).not.toBe(guidanceRevisionFingerprint({ ...baseRev, applicability: baseApp }))
    expect(
      guidanceRevisionFingerprint({
        ...baseRev,
        applicability: { ...baseApp, repositories: ['repo_1'] },
      })
    ).not.toBe(guidanceRevisionFingerprint({ ...baseRev, applicability: baseApp }))
  })
})
