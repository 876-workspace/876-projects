import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  queryRaw: vi.fn(),
  artifactCreate: vi.fn(),
  artifactFindUniqueOrThrow: vi.fn(),
  artifactUpdate: vi.fn(),
  revisionFindFirst: vi.fn(),
  revisionCreate: vi.fn(),
  auditCreate: vi.fn(),
  auditCreateMany: vi.fn(),
  versionUpsert: vi.fn(),
  exposureCreateMany: vi.fn(),
  verificationCreate: vi.fn(),
}))

vi.mock('../../db/index.js', () => ({
  prisma: {
    guidanceExposure: { createMany: mocks.exposureCreateMany },
    verification: { create: mocks.verificationCreate },
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>) =>
      fn({
        $queryRaw: mocks.queryRaw,
        guidanceArtifact: {
          create: mocks.artifactCreate,
          findUniqueOrThrow: mocks.artifactFindUniqueOrThrow,
          update: mocks.artifactUpdate,
        },
        guidanceRevision: {
          findFirst: mocks.revisionFindFirst,
          create: mocks.revisionCreate,
        },
        guidanceAudit: {
          create: mocks.auditCreate,
          createMany: mocks.auditCreateMany,
        },
        guidanceVersion: {
          upsert: mocks.versionUpsert,
        },
      }),
  },
}))

import * as repository from './guidance.repository.js'

const UUIDV7_HEX = /^[0-9a-f]{12}7[0-9a-f]{3}[89ab][0-9a-f]{15}$/

function expectUuidV7(id: string, prefix: string) {
  expect(id).toMatch(new RegExp(`^${prefix}_[0-9a-f]{32}$`))
  expect(id.slice(prefix.length + 1)).toMatch(UUIDV7_HEX)
}

const artifactInput = {
  slug: 'standards-a',
  name: 'Standards A',
  description: 'Guidance artifact description',
  kind: 'rule' as const,
  ownerType: 'organization' as const,
  ownerId: 'org_1',
  scopeType: 'organization' as const,
  scopeId: 'org_1',
  organizationId: 'org_1',
  locked: false,
  sourceMode: 'projects' as const,
  sourceRepositoryId: null,
  sourcePath: null,
  sourceRevision: null,
  sourceChecksum: null,
  sourceSyncedAt: null,
  protected: false,
}

const revisionInput = {
  bodyMarkdown: 'Follow the standard.',
  card: { summary: 'Follow the standard.', rules: ['Rule one'] },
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
    projects: [],
    repositories: [],
  },
  enforcement: 'recommended' as const,
  changeSummary: 'Initial draft',
}

describe('guidance record IDs', () => {
  beforeEach(() => vi.clearAllMocks())

  it('gives artifacts, revisions, audits, exposures and verifications valid schema-checked UUIDv7 IDs', async () => {
    mocks.artifactCreate.mockImplementation(async ({ data }) => ({
      ...data,
      status: 'draft',
      stableRevisionId: null,
      canaryRevisionId: null,
    }))
    mocks.revisionCreate.mockImplementation(async ({ data }) => ({ ...data }))

    const created = await repository.create(artifactInput, {
      actorId: 'user_1',
    })
    const createAuditId = mocks.auditCreate.mock.calls[0]![0].data.id as string
    expectUuidV7(created.id, 'gdnc')
    expectUuidV7(createAuditId, 'gdau')

    mocks.artifactFindUniqueOrThrow.mockResolvedValue({
      ...artifactInput,
      id: created.id,
      scopeKey: 'organization:org_1',
      status: 'draft',
      managedBy: 'console',
      stableRevisionId: null,
      canaryRevisionId: null,
      createdAt: 100n,
      updatedAt: 100n,
    })
    mocks.revisionFindFirst.mockResolvedValueOnce(null)

    const drafted = await repository.draft(
      created.id,
      revisionInput,
      { actorId: 'user_1' },
      'console'
    )
    expect(drafted.drift).toBe(false)
    expect(drafted.revision).not.toBeNull()
    const draftAuditId = mocks.auditCreate.mock.calls[1]![0].data.id as string
    expectUuidV7(drafted.revision!.id, 'gdrv')
    expectUuidV7(draftAuditId, 'gdau')
    expect(createAuditId < draftAuditId).toBe(true)

    mocks.revisionFindFirst.mockResolvedValueOnce({
      ...revisionInput,
      id: drafted.revision!.id,
      guidanceId: created.id,
      revision: 1,
      checksum: drafted.revision!.checksum,
      source: 'console',
      createdByUserId: 'user_1',
      createdAt: 100n,
    })
    mocks.artifactUpdate.mockImplementation(async ({ data }) => ({
      ...artifactInput,
      id: created.id,
      scopeKey: 'organization:org_1',
      status: data.status,
      managedBy: 'console',
      stableRevisionId: null,
      canaryRevisionId: data.canaryRevisionId ?? null,
      createdAt: 100n,
      updatedAt: data.updatedAt,
    }))

    const released = await repository.release(
      created.id,
      drafted.revision!.id,
      'publish-canary',
      { actorId: 'user_1' },
      null
    )
    expect('artifact' in released).toBe(true)
    const releaseAuditId = mocks.auditCreate.mock.calls[2]![0].data.id as string
    expectUuidV7(releaseAuditId, 'gdau')
    expect(draftAuditId < releaseAuditId).toBe(true)

    const promoted = await repository.promote({
      targetArtifact: artifactInput,
      revision: revisionInput,
      actor: { actorId: 'user_1' },
    })
    expectUuidV7(promoted.artifact.id, 'gdnc')
    expectUuidV7(promoted.revision.id, 'gdrv')
    expect(created.id < promoted.artifact.id).toBe(true)
    expect(drafted.revision!.id < promoted.revision.id).toBe(true)
    const promoteAudits = mocks.auditCreateMany.mock.calls[0]![0].data as {
      id: string
    }[]
    expect(promoteAudits).toHaveLength(2)
    expectUuidV7(promoteAudits[0]!.id, 'gdau')
    expectUuidV7(promoteAudits[1]!.id, 'gdau')
    expect(promoteAudits[0]!.id < promoteAudits[1]!.id).toBe(true)

    await repository.recordExposure('exe_1', ['r1', 'r2'], 'session')
    const exposures = mocks.exposureCreateMany.mock.calls[0]![0].data as {
      id: string
    }[]
    expect(exposures).toHaveLength(2)
    for (const exposure of exposures) expectUuidV7(exposure.id, 'gdex')
    expect(exposures[0]!.id < exposures[1]!.id).toBe(true)

    const { id: verificationId } =
      await repository.recordStandardsCheckVerification({
        tenantId: 'tenant_1',
        repositoryId: 'repo_1',
        status: 'passed',
        summary: 'ok',
        failureCount: 0,
        metadata: {},
      })
    expectUuidV7(verificationId, 'verchk')
  })
})
