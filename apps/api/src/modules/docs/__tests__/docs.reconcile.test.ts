import { beforeEach, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({
  changes: vi.fn(),
  pages: vi.fn(),
  revisions: vi.fn(),
  reqResolutions: vi.fn(),
  entities: vi.fn(),
  owners: vi.fn(),
  pathsForEntities: vi.fn(),
  updateEntityDocDepth: vi.fn(),
  resolutions: vi.fn(),
  feature: vi.fn(),
  runFindFirst: vi.fn(),
  resolveForProject: vi.fn(),
  unresolvedRequired: vi.fn(async () => [] as string[]),
  exception: vi.fn(async () => null as unknown),
}))
vi.mock('../docs.duties.js', () => ({
  runUnresolvedRequiredChanges: mocks.unresolvedRequired,
  runDocsException: mocks.exception,
}))
vi.mock('../../../db/index.js', () => ({
  prisma: {
    repositoryChange: { findMany: mocks.changes },
    docsPage: { findMany: mocks.pages },
    docsRevision: { findMany: mocks.revisions },
    docsRequirementResolution: { findMany: mocks.reqResolutions },
    docsProjectConfig: { findFirst: vi.fn(async () => null) },
    run: { findFirst: mocks.runFindFirst },
    softwareEntity: { findMany: mocks.entities },
  },
}))
vi.mock('../docs.policy.js', () => ({
  resolveDocsPolicy: mocks.resolveForProject,
}))
vi.mock('../../software/index.js', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  softwareModuleEnabled: vi.fn(async () => true),
}))
vi.mock('../../tenants/index.js', () => ({
  resolveOrganizationId: vi.fn(async () => 'org_1'),
}))
vi.mock('../docs.requirements.repository.js', () => ({
  ownersForPaths: mocks.owners,
  pathsForEntities: mocks.pathsForEntities,
  updateEntityDocDepth: mocks.updateEntityDocDepth,
  resolutionsForRun: mocks.resolutions,
  runIsFeature: mocks.feature,
}))
import { effectiveDocsPolicy } from './docs.policy.fixture.js'
import {
  docsDebtForRun,
  docsPublishedByExecution,
  evaluateRunDocs,
} from '../docs.reconcile.js'
beforeEach(() => {
  vi.clearAllMocks()
  mocks.changes.mockResolvedValue([
    { observedAt: 200n, changedPaths: [{ path: 'src/users.routes.ts' }] },
  ])
  mocks.pages.mockResolvedValue([])
  mocks.revisions.mockResolvedValue([])
  mocks.reqResolutions.mockResolvedValue([])
  mocks.entities.mockResolvedValue([])
  mocks.owners.mockResolvedValue([])
  mocks.pathsForEntities.mockResolvedValue(new Map())
  mocks.resolutions.mockResolvedValue(new Map())
  mocks.feature.mockResolvedValue(false)
  mocks.runFindFirst.mockResolvedValue(null)
  mocks.resolveForProject.mockResolvedValue(effectiveDocsPolicy())
})
it('reports changed paths without a documentation unit', async () => {
  expect(await evaluateRunDocs('tenant', 'project', 'run')).toMatchObject({
    health: 'needs-attention',
    units: { covered: 0, missing: ['src/users.routes.ts'], stale: [] },
  })
})
it('treats informational-only gaps as clean and open behaviour/contract gaps as debt', async () => {
  mocks.changes.mockResolvedValue([
    { observedAt: 200n, changedPaths: [{ path: 'src/lib/helpers.ts' }] },
  ])
  expect(await evaluateRunDocs('tenant', 'project', 'run')).toMatchObject({
    health: 'clean',
    debt: { contract: [], behaviour: [] },
  })
  mocks.changes.mockResolvedValue([
    {
      observedAt: 200n,
      changedPaths: [
        { path: 'src/users.routes.ts' },
        { path: 'src/late-fees.ts' },
      ],
    },
  ])
  const open = await evaluateRunDocs('tenant', 'project', 'run')
  expect(open.health).toBe('needs-attention')
  expect(open.debt).toEqual({
    contract: ['http-route:endpoint:./users'],
    behaviour: ['business-rule:business-rule:./late-fees'],
    behaviourUnresolved: ['business-rule:business-rule:./late-fees'],
    oldestObservedAt: 200,
  })
  mocks.resolutions.mockResolvedValue(
    new Map([
      ['http-route:endpoint:./users', 'ignored for contracts'],
      [
        'business-rule:business-rule:./late-fees',
        'Specific reason that is long enough.',
      ],
    ])
  )
  expect(
    (await evaluateRunDocs('tenant', 'project', 'run')).debt
  ).toMatchObject({
    contract: ['http-route:endpoint:./users'],
    behaviour: [],
    behaviourUnresolved: [],
  })
})
it('resolves docsDebtForRun with behaviourUnresolved and the Run snapshotted docs.gate or effective fallback', async () => {
  mocks.changes.mockResolvedValue([
    {
      observedAt: 200n,
      changedPaths: [
        { path: 'src/users.routes.ts' },
        { path: 'src/late-fees.ts' },
      ],
    },
  ])
  mocks.runFindFirst.mockImplementation(async () => ({
    trackingPolicySnapshot: null,
    briefs: [
      {
        snapshot: {
          preferences: [{ key: 'docs.gate', value: 'all' }],
        },
      },
    ],
    executions: [],
  }))
  expect(await docsDebtForRun('tenant', 'project', 'run')).toEqual({
    blocked: 2,
    oldestBlockedAt: 200,
    contract: 1,
    behaviour: 1,
    tier1Unresolved: ['http-route:endpoint:./users'],
    behaviourUnresolved: ['business-rule:business-rule:./late-fees'],
    requiredChangesUnresolved: [],
    exception: null,
    gate: 'all',
    required: {
      total: 2,
      missing: 2,
      incomplete: 0,
      incompleteUnitKeys: [],
      depth: 'standard',
    },
  })
  mocks.runFindFirst.mockImplementation(async () => null)
})
it.each([
  [100n, 'needs-attention', ['endpoint:api/users']],
  [300n, 'clean', []],
])(
  'checks publication freshness against stored change evidence',
  async (updatedAt, health, stale) => {
    mocks.pages.mockResolvedValue([
      {
        id: 'page',
        entityId: 'entity',
        unitKey: 'endpoint:api/users',
        unitKind: 'endpoint',
        unitStatus: 'draft',
        sourceAnchors: [{ path: 'src/users.routes.ts' }],
        publishedRevisionId: 'revision',
        updatedAt,
        fields: {
          method: 'GET',
          path: '/users',
          auth: 'Bearer token',
          permissions: [],
          dataScope: 'organization',
          params: [],
          requestBody: 'none',
          responses: { 200: 'User[]' },
          errors: [],
          sideEffects: [],
        },
      },
    ])
    expect(await evaluateRunDocs('tenant', 'project', 'run')).toMatchObject({
      health,
      units: { covered: 1, missing: [], stale },
      evidence: [{ pageId: 'page', docsRevisionId: 'revision' }],
    })
  }
)

it('uses the Run preference snapshot depth first, and falls back to the documentation policy when the snapshot has none', async () => {
  mocks.changes.mockResolvedValue([
    { observedAt: 200n, changedPaths: [{ path: 'src/users.routes.ts' }] },
  ])
  // Snapshot says basic, live preference says extensive -> snapshot wins (clean, no route requirement)
  mocks.runFindFirst.mockResolvedValueOnce({
    trackingPolicySnapshot: null,
    briefs: [
      {
        snapshot: {
          preferences: [{ key: 'docs.depth', value: 'basic' }],
        },
      },
    ],
    executions: [],
  })
  mocks.resolveForProject.mockResolvedValue(
    effectiveDocsPolicy({ depth: 'extensive' })
  )
  const fromSnapshot = await evaluateRunDocs('tenant', 'project', 'run')
  expect(fromSnapshot.requirements).toEqual([])
  expect(fromSnapshot.health).toBe('clean')

  // No snapshot -> falls back to effective preference (basic -> no route requirement)
  mocks.runFindFirst.mockResolvedValueOnce({
    trackingPolicySnapshot: null,
    briefs: [],
    executions: [],
  })
  mocks.resolveForProject.mockResolvedValueOnce(
    effectiveDocsPolicy({ depth: 'basic' })
  )
  const fromFallback = await evaluateRunDocs('tenant', 'project', 'run')
  expect(fromFallback.requirements).toEqual([])
  expect(fromFallback.health).toBe('clean')
})

it('derives and writes entity docDepth from gaps when a Run touches bound paths', async () => {
  mocks.changes.mockResolvedValue([
    { observedAt: 200n, changedPaths: [{ path: 'src/users.routes.ts' }] },
  ])
  mocks.entities.mockResolvedValue([
    {
      id: 'swent_app',
      key: 'users-app',
      kind: 'application',
      parentEntityId: null,
    },
  ])
  mocks.owners.mockResolvedValue([
    {
      entityId: 'swent_app',
      path: 'src/users.routes.ts',
      entityKey: 'users-app',
      entityKind: 'application',
      entityName: 'Users App',
    },
  ])
  mocks.pathsForEntities.mockResolvedValue(
    new Map([['swent_app', ['src/users.routes.ts']]])
  )
  mocks.pages.mockResolvedValue([
    {
      id: 'page_overview',
      entityId: 'swent_app',
      key: 'overview:./users-app',
      unitKey: 'overview:./users-app',
      unitKind: 'overview',
      unitStatus: 'verified',
      sourceAnchors: [{ path: 'src/users.routes.ts' }],
      publishedRevisionId: 'rev_1',
      updatedAt: 300n,
      fields: {
        purpose: 'Users application',
        type: 'service-api',
        owners: ['platform'],
        entryPoints: ['src/users.routes.ts'],
        capabilities: ['users'],
        dependsOn: ['postgres'],
        runLocally: ['pnpm dev'],
      },
    },
  ])

  await evaluateRunDocs('tenant', 'project', 'run')
  expect(mocks.updateEntityDocDepth).toHaveBeenCalledWith(
    'tenant',
    'project',
    'swent_app',
    'outline'
  )
})

it('excludes archived pages in evaluateRunDocs and docsPublishedByExecution', async () => {
  const archivedPage = {
    id: 'page_archived',
    entityId: 'entity',
    unitKey: 'endpoint:api/users',
    unitKind: 'endpoint',
    unitStatus: 'verified',
    sourceAnchors: [{ path: 'src/users.routes.ts' }],
    publishedRevisionId: 'rev_1',
    archivedAt: new Date('2026-11-18T18:20:00.000Z'),
    updatedAt: 300n,
    sections: [],
  }
  const livePage = {
    id: 'page_live',
    entityId: 'entity',
    unitKey: 'endpoint:api/live',
    unitKind: 'endpoint',
    unitStatus: 'verified',
    sourceAnchors: [{ path: 'src/other.routes.ts' }],
    publishedRevisionId: 'rev_2',
    archivedAt: null,
    updatedAt: 300n,
    sections: [],
  }
  mocks.pages.mockImplementation(
    async ({ where }: { where: { archivedAt?: unknown } }) =>
      where.archivedAt === null
        ? [archivedPage, livePage].filter((p) => p.archivedAt === null)
        : [archivedPage, livePage]
  )

  const evalResult = await evaluateRunDocs('tenant', 'project', 'run')
  expect(mocks.pages).toHaveBeenCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({
        lifecycle: { not: 'archived' },
        archivedAt: null,
      }),
    })
  )
  expect(evalResult.units.missing).toEqual(['src/users.routes.ts'])
  expect(evalResult.evidence).toEqual([])

  mocks.pages.mockClear()
  mocks.revisions.mockResolvedValueOnce([
    { pageId: 'page_archived' },
    { pageId: 'page_live' },
  ])
  const published = await docsPublishedByExecution(
    'tenant',
    'project',
    'run',
    'exec_1'
  )
  expect(mocks.pages).toHaveBeenCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({ archivedAt: null }),
    })
  )
  expect(published.pages.map((p) => p.unitKey)).toEqual(['endpoint:api/live'])
})

it('never lets a snapshot weaken the policy gate and resolves an unset policy to the organization default', async () => {
  mocks.runFindFirst.mockImplementation(async () => ({
    trackingPolicySnapshot: null,
    briefs: [
      { snapshot: { preferences: [{ key: 'docs.gate', value: 'off' }] } },
    ],
    executions: [],
  }))
  mocks.resolveForProject.mockResolvedValue(
    effectiveDocsPolicy({ enforcement: 'strict', scope: 'all' })
  )
  expect((await docsDebtForRun('tenant', 'project', 'run')).gate).toBe('all')
  mocks.runFindFirst.mockImplementation(async () => null)
  mocks.resolveForProject.mockResolvedValue(effectiveDocsPolicy())
  expect((await docsDebtForRun('tenant', 'project', 'run')).gate).toBe(
    'contracts'
  )
  mocks.resolveForProject.mockResolvedValue(
    effectiveDocsPolicy({ enforcement: 'advisory' })
  )
  expect((await docsDebtForRun('tenant', 'project', 'run')).gate).toBe('off')
})

it('holds a Run for required entity changes without a draft, and an exception releases the hold (D10)', async () => {
  mocks.changes.mockResolvedValue([
    {
      observedAt: 200n,
      changedPaths: [{ path: 'packages/sdk/src/issues.ts' }],
    },
  ])
  mocks.runFindFirst.mockImplementation(async () => ({
    trackingPolicySnapshot: null,
    briefs: [
      { snapshot: { preferences: [{ key: 'docs.gate', value: 'contracts' }] } },
    ],
    executions: [],
  }))
  mocks.unresolvedRequired.mockResolvedValueOnce([
    'sdk-method:packages/sdk/issues.create',
  ])
  const held = await docsDebtForRun('tenant', 'project', 'run')
  expect(held.tier1Unresolved).toContain(
    'sdk-method:packages/sdk/issues.create'
  )
  expect(held.requiredChangesUnresolved).toEqual([
    'sdk-method:packages/sdk/issues.create',
  ])
  mocks.unresolvedRequired.mockResolvedValueOnce([
    'sdk-method:packages/sdk/issues.create',
  ])
  mocks.exception.mockResolvedValueOnce({
    reason: 'The SDK change is internal; docs follow in the next release.',
    recordedBy: 'user_1',
    recordedAt: 300,
  })
  const released = await docsDebtForRun('tenant', 'project', 'run')
  expect(released.tier1Unresolved).toEqual([])
  expect(released.blocked).toBe(0)
  expect(released.exception?.recordedBy).toBe('user_1')
  mocks.runFindFirst.mockImplementation(async () => null)
})
