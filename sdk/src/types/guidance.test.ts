import { describe, expect, it } from 'vitest'
import {
  computeGuidanceStats,
  guidanceApplicabilitySchema,
  guidanceArtifactInputSchema,
  guidanceArtifactSchema,
  guidanceRevisionSchema,
  guidanceRevisionInputSchema,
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

  it('still rejects structurally invalid responses', () => {
    expect(
      guidanceArtifactSchema.safeParse({ ...artifact, status: 'bogus' }).success
    ).toBe(false)
    expect(
      guidanceRevisionSchema.safeParse({ ...revision, checksum: 'nope' })
        .success
    ).toBe(false)
  })
})

describe('Phase 14a applicability, repository, and size stats schemas', () => {
  it('defaults applicability projects and repositories to [] and enforces limits', () => {
    const empty = guidanceApplicabilitySchema.parse({})
    expect(empty.projects).toEqual([])
    expect(empty.repositories).toEqual([])

    const max = Array.from({ length: 200 }, (_, i) => `prj_${i}`)
    expect(
      guidanceApplicabilitySchema.parse({ projects: max }).projects
    ).toHaveLength(200)
    expect(
      guidanceApplicabilitySchema.safeParse({ projects: [...max, 'prj_200'] })
        .success
    ).toBe(false)
    expect(
      guidanceApplicabilitySchema.safeParse({ repositories: [''] }).success
    ).toBe(false)
    expect(
      guidanceApplicabilitySchema.safeParse({ projects: ['a'.repeat(101)] })
        .success
    ).toBe(false)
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
    ).not.toBe(
      guidanceRevisionFingerprint({ ...baseRev, applicability: baseApp })
    )
    expect(
      guidanceRevisionFingerprint({
        ...baseRev,
        applicability: { ...baseApp, repositories: ['repo_1'] },
      })
    ).not.toBe(
      guidanceRevisionFingerprint({ ...baseRev, applicability: baseApp })
    )
  })
})
