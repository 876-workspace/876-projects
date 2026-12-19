import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DOCS_TEMPLATES,
  type DocsCollectorSnapshot,
} from '@876/projects/contracts'
import { fingerprintJsonContract } from '@876/projects/fingerprints'
import type { PrismaClient } from '../../../db/generated/prisma/client.js'

const mocks = vi.hoisted(() => ({
  prismaRef: { current: null as unknown as PrismaClient },
  tenants: { resolveTenant: vi.fn() },
  projects: { resolveProject: vi.fn() },
  software: {
    findProjectSource: vi.fn(),
    findEntityById: vi.fn(),
    findEntityByKey: vi.fn(),
    upsertSoftwareEntity: vi.fn(),
    setEntityDocDepth: vi.fn(),
  },
}))
vi.mock('../../../db/index.js', () => ({
  get prisma() {
    return mocks.prismaRef.current
  },
}))
vi.mock('../../tenants/index.js', () => mocks.tenants)
vi.mock('../../projects/index.js', () => mocks.projects)
vi.mock('../../software/index.js', () => mocks.software)
const { collectReference } = await import('../docs.collectors.js')
const { buildSetMenu, createPlacer, generatorForSections, mcpToolsFrom } =
  await import('../docs.catalog.js')

type Row = Record<string, unknown> & { id: string }
type StatisticsSnapshot = Extract<
  DocsCollectorSnapshot,
  { collectorKey: 'statistics' }
>
function snapshot(
  overrides: Partial<StatisticsSnapshot> = {}
): StatisticsSnapshot {
  const metric = {
    key: 'paid',
    owner: 'billing',
    category: 'revenue',
    unit: 'count',
    dataScope: 'organization',
    definition: 'Paid invoices, excluding voided invoices.',
    source: 'apps/api/src/metrics/sales.ts#paid',
    module: 'invoices',
  }
  const payload = overrides.payload ?? {
    metrics: [
      metric,
      {
        ...metric,
        key: 'overdue',
        source: 'apps/api/src/metrics/sales.ts#overdue',
      },
    ],
    reports: [
      {
        key: 'monthly',
        owner: 'billing',
        category: 'revenue',
        dataScope: 'organization',
        definition: 'Monthly paid invoice totals.',
        source: 'apps/api/src/reports/monthly.ts',
        columns: [
          { name: 'total', type: 'number', description: 'Paid amount.' },
        ],
        filters: [
          { name: 'month', type: 'string', description: 'Calendar month.' },
        ],
      },
    ],
  }
  return {
    collectorKey: 'statistics',
    collectorVersion: '1',
    sourceId: 'source',
    sourcePath: 'statistics.json',
    trust: 'client-observed',
    observedRevision: null,
    collectedAt: 100,
    ...overrides,
    payload,
    fingerprint:
      overrides.fingerprint ??
      fingerprintJsonContract('collector-snapshot', payload).fingerprint,
  }
}

function database() {
  const pages: Row[] = [],
    sections: Row[] = [],
    generated: Row[] = [],
    snapshots: Row[] = [],
    createdEntities: Row[] = [],
    publications: Row[] = []
  const sdkEntity: Record<string, unknown> & {
    id: string
    key: string
    kind: string
    name: string
  } = {
    id: 'sdk-owner',
    key: 'sdk',
    kind: 'package',
    name: 'SDK',
    attributes: {},
  }
  const areas = [
    {
      id: 'area-invoices',
      tenantId: 'tenant',
      projectId: 'project',
      kind: 'area',
      module: 'invoices',
    },
    {
      id: 'area-foreign',
      tenantId: 'tenant',
      projectId: 'other-project',
      kind: 'area',
      module: 'foreign',
    },
  ]
  const pageWithSections = (page: Row | undefined) =>
    page
      ? {
          ...page,
          sections: sections
            .filter((s) => s.pageId === page.id)
            .map((s) => ({
              ...s,
              generatedSource:
                generated.find((g) => g.sectionId === s.id) ?? null,
            })),
        }
      : null
  const tx = {
    $executeRaw: vi.fn().mockResolvedValue(1),
    $queryRaw: vi.fn().mockResolvedValue([]),
    docsProjectConfig: {
      findFirst: vi.fn().mockResolvedValue({
        profile: {
          containers: [
            {
              path: 'apps/api',
              name: 'API',
              type: 'service-api',
              prototype: false,
              signals: [],
            },
            {
              path: 'sdk',
              name: 'SDK',
              type: 'library-sdk',
              prototype: false,
              signals: [],
            },
          ],
          classifiedAt: '2026-11-14T00:00:00Z',
          detectorVersion: '1',
        },
      }),
    },
    softwareBinding: {
      findMany: vi.fn().mockImplementation(async ({ where }) =>
        [
          { locator: 'apps/api', links: [{ ownerId: 'api-owner' }] },
          {
            locator: 'apps/api/src/metrics',
            links: [{ ownerId: 'metrics-owner' }],
          },
          { locator: 'sdk', links: [{ ownerId: 'sdk-owner' }] },
        ].filter((b) => where.locator.in.includes(b.locator))
      ),
    },
    softwareEntity: {
      findMany: vi.fn().mockImplementation(async ({ where }) => {
        const all = [
          { id: 'api-owner', key: 'api', kind: 'service', name: 'API' },
          {
            id: 'metrics-owner',
            key: 'billing',
            kind: 'subsystem',
            name: 'Billing',
          },
          sdkEntity,
          ...createdEntities,
        ]
        return where?.id?.in
          ? all.filter((e) => where.id.in.includes(e.id))
          : all
      }),
      upsert: vi.fn().mockImplementation(async ({ where, create, update }) => {
        const key = where.tenantId_projectId_key.key
        const existing = createdEntities.find((e) => e.key === key)
        if (existing) {
          Object.assign(existing, update)
          return existing
        }
        createdEntities.push(create)
        return create
      }),
      update: vi.fn().mockImplementation(async ({ where, data }) => {
        if (where.id === sdkEntity.id) {
          Object.assign(sdkEntity, data)
        }
        return sdkEntity
      }),
      findFirst: vi
        .fn()
        .mockImplementation(
          async ({ where }) =>
            areas.find(
              (a) =>
                a.tenantId === where.tenantId &&
                a.projectId === where.projectId &&
                a.kind === where.kind &&
                a.module === where.attributes.equals
            ) ?? null
        ),
    },
    projectSource: {
      findFirst: vi.fn().mockResolvedValue({ id: 'source', key: 'repository' }),
    },
    docsCollectorSnapshot: {
      findUnique: vi
        .fn()
        .mockImplementation(
          async ({ where }) =>
            snapshots.find((s) =>
              Object.entries(
                where.tenantId_projectId_sourceId_collectorKey_sourcePath
              ).every(([k, v]) => s[k] === v)
            ) ?? null
        ),
      findMany: vi
        .fn()
        .mockImplementation(async ({ where }) =>
          snapshots.filter(
            (s) =>
              s.tenantId === where.tenantId &&
              s.projectId === where.projectId &&
              s.collectorKey === where.collectorKey
          )
        ),
      upsert: vi.fn().mockImplementation(async ({ create, update }) => {
        const existing = snapshots.find(
          (s) =>
            s.sourceId === create.sourceId &&
            s.collectorKey === create.collectorKey &&
            s.sourcePath === create.sourcePath
        )
        if (existing) {
          Object.assign(existing, update)
          return existing
        }
        snapshots.push(create)
        return create
      }),
    },
    docsPage: {
      findUnique: vi
        .fn()
        .mockImplementation(
          async ({ where }) =>
            pages.find((p) =>
              where.id
                ? p.id === where.id
                : p.projectId === where.projectId_key?.projectId &&
                  p.key === where.projectId_key?.key
            ) ?? null
        ),
      findFirst: vi
        .fn()
        .mockImplementation(async ({ where }) =>
          pageWithSections(
            pages.find((p) =>
              where.id
                ? p.id === where.id &&
                  p.tenantId === where.tenantId &&
                  p.projectId === where.projectId
                : p.tenantId === where.tenantId &&
                  p.projectId === where.projectId &&
                  p.unitKey === where.unitKey
            )
          )
        ),
      create: vi.fn().mockImplementation(async ({ data }) => {
        const page = {
          lifecycle: 'active',
          structureVersion: 1,
          publishedRevisionId: null,
          ...data,
        }
        pages.push(page)
        return page
      }),
      update: vi.fn().mockImplementation(async ({ where, data }) => {
        const index = pages.findIndex((p) => p.id === where.id)
        const updated = { ...pages[index]!, ...data }
        pages[index] = updated
        return updated
      }),
      findUniqueOrThrow: vi
        .fn()
        .mockImplementation(async ({ where }) =>
          pages.find((p) => p.id === where.id)!
        ),
    },
    docsSection: {
      create: vi.fn().mockImplementation(async ({ data }) => {
        const section = {
          version: 1,
          bodyMarkdown: null,
          sourceFingerprint: null,
          ...data,
        }
        sections.push(section)
        return section
      }),
      findUnique: vi
        .fn()
        .mockImplementation(
          async ({ where }) =>
            sections.find((s) =>
              where.id
                ? s.id === where.id
                : s.pageId === where.pageId_key?.pageId &&
                  s.key === where.pageId_key?.key
            ) ?? null
        ),
      findFirst: vi.fn().mockImplementation(async ({ where }) => {
        const section = sections.find(
          (s) =>
            s.id === where.id &&
            s.tenantId === where.tenantId &&
            s.projectId === where.projectId
        )
        if (!section) return null
        return {
          ...section,
          generatedSource:
            generated.find((g) => g.sectionId === section.id) ?? null,
        }
      }),
      findFirstOrThrow: vi
        .fn()
        .mockImplementation(async ({ where }) =>
          sections.find((s) => s.id === where.id)!
        ),
      findUniqueOrThrow: vi.fn().mockImplementation(async ({ where }) => {
        const section = sections.find((s) => s.id === where.id)!
        return {
          ...section,
          generatedSource:
            generated.find((g) => g.sectionId === section.id) ?? null,
        }
      }),
      update: vi.fn().mockImplementation(async ({ where, data }) => {
        const section = sections.find((s) => s.id === where.id)!
        Object.assign(section, {
          ...data,
          version: Number(section.version) + data.version.increment,
        })
        return section
      }),
      findMany: vi
        .fn()
        .mockImplementation(async ({ where }) =>
          sections.filter((s) => s.pageId === where.pageId)
        ),
    },
    docsGeneratedSource: {
      upsert: vi.fn().mockImplementation(async ({ where, create, update }) => {
        const existing = generated.find((s) => s.sectionId === where.sectionId)
        if (existing) {
          Object.assign(existing, update)
          return existing
        }
        generated.push(create)
        return create
      }),
    },
    docsPageLink: {
      createMany: vi.fn().mockResolvedValue({ count: 1 }),
      deleteMany: vi.fn(),
    },
    docsSearchDocument: { deleteMany: vi.fn(), create: vi.fn() },
    docsRevision: { create: vi.fn(), updateMany: vi.fn() },
    docsPageRelease: { create: vi.fn() },
    project: {
      findFirst: vi.fn().mockResolvedValue({ name: '876 Projects' }),
    },
    docsPublication: {
      findFirst: vi
        .fn()
        .mockImplementation(
          async ({ where }: { where: Row }) =>
            publications.find(
              (row) =>
                row.kind === where.kind &&
                row.subjectEntityId === where.subjectEntityId
            ) ?? null
        ),
      createMany: vi
        .fn()
        .mockImplementation(async ({ data }: { data: Row[] }) => {
          publications.push(...data)
          return { count: data.length }
        }),
    },
  }
  const db = {
    ...tx,
    $transaction: vi.fn().mockImplementation(async (work) => work(tx)),
  }
  // This is the Prisma boundary: the fake exposes only operations exercised by the writer.
  mocks.prismaRef.current = db as unknown as PrismaClient
  return {
    ...tx,
    pages,
    sections,
    generated,
    publications,
    snapshots,
    sdkEntity,
    createdEntities,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.tenants.resolveTenant.mockResolvedValue({ id: 'tenant' })
  mocks.projects.resolveProject.mockResolvedValue({ id: 'project' })
  mocks.software.findProjectSource.mockResolvedValue({
    id: 'source',
    key: 'repository',
  })
})

describe('statistics generated references', () => {
  it('publishes two metrics and a report with every template field and source owner', async () => {
    const db = database(),
      input = snapshot()
    const result = await collectReference('organization', 'project', {
      snapshot: input,
    })
    expect(result).toEqual({
      data: {
        object: 'projects.docs-collection',
        pageKey: db.pages[0]!.key,
        sectionId: db.sections[0]!.id,
        refreshed: true,
        fingerprint: input.fingerprint,
        warnings: [],
        pagesCreated: 3,
      },
      error: null,
    })
    expect(
      db.pages.map((p) => [p.unitKey, p.entityId, p.mode, p.unitStatus])
    ).toEqual([
      [
        'metric:apps/api/billing.paid',
        'metrics-owner',
        'reference',
        'verified',
      ],
      [
        'metric:apps/api/billing.overdue',
        'metrics-owner',
        'reference',
        'verified',
      ],
      [
        'analytics-report:apps/api/billing.monthly',
        'api-owner',
        'reference',
        'verified',
      ],
    ])
    const entries = [...input.payload.metrics, ...input.payload.reports]
    for (const [index, page] of db.pages.entries()) {
      const fields = db.sections.find(
        (s) => s.pageId === page.id && s.key === 'fields'
      )!
      const parsed = JSON.parse(String(fields.bodyMarkdown).slice(8, -4))
      const { module: _module, ...expected } = entries[index]!
      void _module
      expect(parsed).toEqual(expected)
      expect(fields.owner).toBe('generated-schema')
      expect(
        db.sections
          .filter((s) => s.pageId === page.id && s.owner === 'authored')
          .map((s) => s.title)
      ).toEqual(
        DOCS_TEMPLATES[index === 2 ? 'analytics-report' : 'metric'].sections
      )
    }
    expect(db.docsRevision.create).toHaveBeenCalledTimes(3)
    expect(db.docsPageRelease.create).toHaveBeenCalledTimes(3)
    expect(db.docsRevision.create.mock.calls[0]![0].data).toMatchObject({
      publicationBoundary: 'workspace-observation',
      publicationRevision: null,
      draftedByKind: 'generator',
      sections: {
        create: expect.arrayContaining([
          expect.objectContaining({ key: 'fields', owner: 'generated-schema' }),
          expect.objectContaining({ key: 'section-1', owner: 'authored' }),
        ]),
      },
    })
    expect(mocks.software.upsertSoftwareEntity).not.toHaveBeenCalled()
  })

  it('writes no pages, sections, links, search rows or publications for an unchanged collection', async () => {
    const db = database(),
      input = snapshot()
    await collectReference('organization', 'project', { snapshot: input })
    vi.clearAllMocks()
    const result = await collectReference('organization', 'project', {
      snapshot: input,
    })
    expect(result).toEqual({
      data: {
        object: 'projects.docs-collection',
        pageKey: db.pages[0]!.key,
        sectionId: db.sections[0]!.id,
        refreshed: false,
        fingerprint: input.fingerprint,
        warnings: [],
        pagesCreated: 0,
      },
      error: null,
    })
    for (const write of [
      db.docsPage.create,
      db.docsPage.update,
      db.docsSection.create,
      db.docsSection.update,
      db.docsGeneratedSource.upsert,
      db.docsRevision.create,
      db.docsPageRelease.create,
      db.docsPageLink.createMany,
      db.docsSearchDocument.create,
      db.docsSearchDocument.deleteMany,
      db.docsPageLink.deleteMany,
      db.docsCollectorSnapshot.upsert,
    ])
      expect(write).not.toHaveBeenCalled()
  })

  it('links module statistics only to matching Product Areas in the same Project', async () => {
    const db = database(),
      input = snapshot()
    input.payload.metrics[1]!.module = 'foreign'
    const result = await collectReference('organization', 'project', {
      snapshot: snapshot({ payload: input.payload }),
    })
    expect(result.error).toBeNull()
    expect(db.docsPageLink.createMany).toHaveBeenCalledExactlyOnceWith({
      data: [
        {
          id: expect.any(String),
          tenantId: 'tenant',
          projectId: 'project',
          pageId: db.pages[0]!.id,
          targetType: 'software-entity',
          targetId: 'area-invoices',
          relation: 'covers',
          createdAt: expect.any(BigInt),
        },
      ],
      skipDuplicates: true,
    })
    expect(db.softwareEntity.findFirst).toHaveBeenCalledWith({
      where: {
        tenantId: 'tenant',
        projectId: 'project',
        kind: 'area',
        archivedAt: null,
        attributes: { path: ['moduleKey'], equals: 'invoices' },
      },
      select: { id: true },
      orderBy: { id: 'asc' },
    })
  })

  it('retains authored prose when one statistic changes and republishes only that page', async () => {
    const db = database(),
      first = snapshot()
    await collectReference('organization', 'project', { snapshot: first })
    const prose = db.sections.find((s) => s.owner === 'authored')!
    prose.bodyMarkdown = 'This calculation was reviewed by the billing team.'
    const payload = structuredClone(first.payload)
    payload.metrics[0]!.definition =
      'Paid invoices, excluding voided and refunded invoices.'
    vi.clearAllMocks()
    const result = await collectReference('organization', 'project', {
      snapshot: snapshot({ payload, collectedAt: 101 }),
    })
    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({ refreshed: true, pagesCreated: 0 })
    expect(db.docsRevision.create).toHaveBeenCalledTimes(1)
    expect(db.docsSection.update).toHaveBeenCalledTimes(1)
    expect(prose.bodyMarkdown).toBe(
      'This calculation was reviewed by the billing team.'
    )
    expect(
      db.docsRevision.create.mock.calls[0]![0].data.sections.create
    ).toContainEqual(
      expect.objectContaining({
        sectionId: prose.id,
        bodyMarkdown: prose.bodyMarkdown,
        owner: 'authored',
      })
    )
  })

  it('rejects an older differing snapshot before writing pages', async () => {
    const db = database(),
      canonical = snapshot({ collectedAt: 101 })
    db.snapshots.push({
      id: 'canonical',
      tenantId: 'tenant',
      projectId: 'project',
      ...canonical,
      collectedAt: 101n,
    })
    const payload = structuredClone(canonical.payload)
    payload.metrics[0]!.unit = 'currency'
    const result = await collectReference('organization', 'project', {
      snapshot: snapshot({ payload }),
    })
    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({ code: 'projects/invalid-request' })
    expect(db.docsPage.create).not.toHaveBeenCalled()
    expect(db.docsCollectorSnapshot.upsert).not.toHaveBeenCalled()
  })

  it('removes only the previous generated Product Area link when its module is removed', async () => {
    const db = database(),
      first = snapshot()
    await collectReference('organization', 'project', { snapshot: first })
    const payload = structuredClone(first.payload)
    delete payload.metrics[0]!.module
    vi.clearAllMocks()
    const result = await collectReference('organization', 'project', {
      snapshot: snapshot({ payload, collectedAt: 101 }),
    })
    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({ refreshed: true, pagesCreated: 0 })
    expect(db.docsPageLink.deleteMany).toHaveBeenCalledExactlyOnceWith({
      where: {
        tenantId: 'tenant',
        projectId: 'project',
        pageId: db.pages[0]!.id,
        targetType: 'software-entity',
        targetId: 'area-invoices',
        relation: 'covers',
      },
    })
    expect(db.docsRevision.create).toHaveBeenCalledTimes(1)
  })

  it('refuses to overwrite statistic pages claimed by a different registry source', async () => {
    const db = database()
    await collectReference('organization', 'project', { snapshot: snapshot() })
    vi.clearAllMocks()
    const result = await collectReference('organization', 'project', {
      snapshot: snapshot({ sourcePath: 'other-statistics.json' }),
    })
    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({
      code: 'projects/docs-section-conflict',
    })
    expect(db.docsSection.update).not.toHaveBeenCalled()
    expect(db.docsRevision.create).not.toHaveBeenCalled()
  })

  it('publishes statistics with the exact accepted clean local commit evidence', async () => {
    const db = database()
    const sourceEvidence = {
      key: 'repository',
      rootPath: null,
      vcs: {
        provider: 'github' as const,
        branch: 'feature/statistics',
        revision: 'revision-1',
      },
      worktree: { clean: true, scope: null },
      trust: 'client-observed' as const,
      observedAt: 99,
    }
    const result = await collectReference('organization', 'project', {
      snapshot: snapshot({ sourceEvidence, observedRevision: 'revision-1' }),
      acceptedLocalCommit: 'revision-1',
    })
    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({ refreshed: true, pagesCreated: 3 })
    for (const [call] of db.docsRevision.create.mock.calls)
      expect(call.data).toMatchObject({
        publicationBoundary: 'local-commit',
        publicationRevision: 'revision-1',
        mergeRevision: null,
        publicationEvidence: {
          sourceId: 'source',
          vcs: sourceEvidence.vcs,
          worktree: sourceEvidence.worktree,
        },
      })
    expect(db.docsRevision.create).toHaveBeenCalledTimes(3)
  })

  it('refuses to claim local commit publication from dirty worktree evidence', async () => {
    const db = database()
    const result = await collectReference('organization', 'project', {
      snapshot: snapshot({
        observedRevision: 'revision-1',
        sourceEvidence: {
          key: 'repository',
          rootPath: null,
          vcs: { provider: 'github', branch: null, revision: 'revision-1' },
          worktree: { clean: false, scope: null },
          trust: 'client-observed',
          observedAt: 99,
        },
      }),
      acceptedLocalCommit: 'revision-1',
    })
    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({ code: 'projects/invalid-request' })
    expect(db.docsCollectorSnapshot.upsert).not.toHaveBeenCalled()
    expect(db.docsRevision.create).not.toHaveBeenCalled()
  })

  it('rejects a canonical snapshot that advances before the catalog lock is taken', async () => {
    const db = database()
    db.docsCollectorSnapshot.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        fingerprint: 'advanced',
        observedRevision: null,
      })
    const result = await collectReference('organization', 'project', {
      snapshot: snapshot(),
    })
    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({ code: 'projects/invalid-request' })
    expect(db.docsPage.create).not.toHaveBeenCalled()
    expect(db.docsRevision.create).not.toHaveBeenCalled()
    expect(db.$executeRaw).toHaveBeenCalledTimes(3)
  })

  it('refuses an export with an unowned source without partially publishing other entries', async () => {
    const db = database(),
      input = snapshot()
    input.payload.reports[0]!.source = 'unowned/reports/monthly.ts'
    const result = await collectReference('organization', 'project', {
      snapshot: snapshot({ payload: input.payload }),
    })
    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({
      code: 'projects/docs-unit-owner-not-found',
    })
    expect(db.docsPage.create).not.toHaveBeenCalled()
    expect(db.docsRevision.create).not.toHaveBeenCalled()
    expect(mocks.software.upsertSoftwareEntity).not.toHaveBeenCalled()
  })

  it('refuses duplicate unit identities before writing any pages', async () => {
    const db = database(),
      input = snapshot()
    input.payload.metrics[1] = { ...input.payload.metrics[0]! }
    const result = await collectReference('organization', 'project', {
      snapshot: snapshot({ payload: input.payload }),
    })
    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({ code: 'projects/invalid-request' })
    expect(db.docsPage.create).not.toHaveBeenCalled()
  })

  it('refuses to replace authored template fields', async () => {
    const db = database()
    db.pages.push({
      id: 'authored-page',
      tenantId: 'tenant',
      projectId: 'project',
      unitKey: 'metric:apps/api/billing.paid',
      unitKind: 'metric',
      lifecycle: 'active',
    })
    db.sections.push({
      id: 'authored-fields',
      pageId: 'authored-page',
      key: 'fields',
      owner: 'authored',
    })
    const result = await collectReference('organization', 'project', {
      snapshot: snapshot(),
    })
    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({
      code: 'projects/docs-section-conflict',
    })
    expect(db.docsPage.create).not.toHaveBeenCalled()
    expect(db.docsSection.update).not.toHaveBeenCalled()
  })

  it.each([
    '/etc/passwd',
    '../private/statistics.ts',
    'apps/api/../../private.ts',
  ])('rejects unsafe statistic source %s', async (source) => {
    const db = database(),
      input = snapshot()
    input.payload.metrics[0]!.source = source
    const result = await collectReference('organization', 'project', {
      snapshot: snapshot({ payload: input.payload }),
    })
    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({ code: 'projects/invalid-request' })
    expect(db.docsCollectorSnapshot.upsert).not.toHaveBeenCalled()
    expect(db.docsPage.create).not.toHaveBeenCalled()
  })
})

type TypedocCollectorSnapshot = Extract<
  DocsCollectorSnapshot,
  { collectorKey: 'typedoc' }
>

function typedocSnapshot(
  overrides: Partial<TypedocCollectorSnapshot> = {}
): TypedocCollectorSnapshot {
  const payload: TypedocCollectorSnapshot['payload'] = overrides.payload ?? {
    package: {
      name: '@876/projects',
      version: '0.4.2',
    },
    resources: [
      {
        name: 'releases',
        importPath: '@876/projects',
        object: [
          {
            name: 'id',
            type: 'string',
            required: true,
            nullable: false,
            description: 'Release identifier.',
          },
          {
            name: 'version',
            type: 'string',
            required: true,
            nullable: false,
            description: 'Semantic version.',
          },
        ],
        methods: [
          {
            name: 'releases.create',
            signature:
              'releases.create(organizationId: string, projectId: string, input: CreateReleaseInput): Promise<Result<Release>>',
            parameters: [
              {
                name: 'organizationId',
                type: 'string',
                required: true,
                default: null,
                description: 'Organization ID.',
              },
              {
                name: 'projectId',
                type: 'string',
                required: true,
                default: null,
                description: 'Project ID.',
              },
              {
                name: 'input',
                type: 'CreateReleaseInput',
                required: true,
                default: null,
                description: 'Release payload.',
              },
              {
                name: 'input.version',
                type: 'string',
                required: true,
                default: null,
                description: 'Tag version.',
              },
            ],
            returns: {
              type: 'Promise<Result<Release>>',
              description: 'The created release.',
            },
            source: 'sdk/src/resources/releases.ts',
          },
        ],
      },
    ],
  }
  return {
    collectorKey: 'typedoc',
    collectorVersion: '1',
    sourceId: 'source',
    sourcePath: 'sdk/typedoc.json',
    trust: 'client-observed',
    observedRevision: null,
    collectedAt: 100,
    ...overrides,
    payload,
    fingerprint:
      overrides.fingerprint ??
      fingerprintJsonContract('collector-snapshot', payload).fingerprint,
  }
}

describe('typedoc generated references', () => {
  it('creates sdk-resource and sdk-method draft pages with generator-owned fields and sets package version', async () => {
    const db = database(),
      input = typedocSnapshot()
    const result = await collectReference('organization', 'project', {
      snapshot: input,
    })
    expect(result).toEqual({
      data: {
        object: 'projects.docs-collection',
        pageKey: db.pages[0]!.key,
        sectionId: db.sections[0]!.id,
        refreshed: true,
        fingerprint: input.fingerprint,
        warnings: [],
        pagesCreated: 2,
      },
      error: null,
    })
    expect(
      db.pages.map((p) => [p.unitKey, p.entityId, p.unitKind, p.unitStatus])
    ).toEqual([
      ['sdk-resource:sdk/releases', 'sdk-owner', 'sdk-resource', 'draft'],
      ['sdk-method:sdk/releases.create', 'sdk-owner', 'sdk-method', 'draft'],
    ])
    expect(db.sdkEntity.attributes).toEqual({ version: '0.4.2' })

    const resourceFields = db.sections.find(
      (s) => s.pageId === db.pages[0]!.id && s.key === 'fields'
    )!
    expect(
      JSON.parse(String(resourceFields.bodyMarkdown).slice(8, -4))
    ).toEqual({
      name: 'releases',
      package: '@876/projects',
      object: input.payload.resources[0]!.object,
      methods: ['sdk-method:sdk/releases.create'],
    })

    const methodFields = db.sections.find(
      (s) => s.pageId === db.pages[1]!.id && s.key === 'fields'
    )!
    expect(JSON.parse(String(methodFields.bodyMarkdown).slice(8, -4))).toEqual({
      resource: 'sdk-resource:sdk/releases',
      signature: input.payload.resources[0]!.methods[0]!.signature,
      parameters: input.payload.resources[0]!.methods[0]!.parameters,
      returns: input.payload.resources[0]!.methods[0]!.returns,
    })
  })

  it('preserves agent-owned description, examples and prose when refreshing signature', async () => {
    const db = database(),
      first = typedocSnapshot()
    await collectReference('organization', 'project', { snapshot: first })

    // Simulate docs_write updating agent-owned fields (description, examples) and prose on the method page.
    const methodPage = db.pages.find(
      (p) => p.unitKey === 'sdk-method:sdk/releases.create'
    )!
    const methodFieldsSection = db.sections.find(
      (s) => s.pageId === methodPage.id && s.key === 'fields'
    )!
    const currentFields = JSON.parse(
      String(methodFieldsSection.bodyMarkdown).slice(8, -4)
    )
    const docsWriteFields = {
      ...currentFields,
      signature: 'releases.create(stale: string): Promise<void>',
      description: 'Creates a new release for the project.',
      examples: [
        {
          language: 'ts',
          title: 'Create a release',
          code: "await client.releases.create('org', 'proj', { version: '1.0.0' })",
        },
      ],
      since: '0.4.0',
    }
    methodFieldsSection.bodyMarkdown =
      '```json\n' + JSON.stringify(docsWriteFields, null, 2) + '\n```'
    methodFieldsSection.owner = 'authored'
    const proseSection = db.sections.find(
      (s) => s.pageId === methodPage.id && s.key === 'section-1'
    )!
    proseSection.bodyMarkdown = 'Call `releases.create` to cut a release.'

    // Collect updated snapshot where signature changed.
    const nextPayload = structuredClone(first.payload)
    nextPayload.resources[0]!.methods[0]!.signature =
      'releases.create(organizationId: string, projectId: string, input: CreateReleaseInput, options?: RequestOptions): Promise<Result<Release>>'
    const second = typedocSnapshot({ payload: nextPayload, collectedAt: 101 })

    const result = await collectReference('organization', 'project', {
      snapshot: second,
    })
    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({ refreshed: true, pagesCreated: 0 })

    const refreshedFields = JSON.parse(
      String(methodFieldsSection.bodyMarkdown).slice(8, -4)
    )
    expect(refreshedFields).toEqual({
      resource: 'sdk-resource:sdk/releases',
      signature:
        'releases.create(organizationId: string, projectId: string, input: CreateReleaseInput, options?: RequestOptions): Promise<Result<Release>>',
      parameters: first.payload.resources[0]!.methods[0]!.parameters,
      returns: first.payload.resources[0]!.methods[0]!.returns,
      description: 'Creates a new release for the project.',
      examples: [
        {
          language: 'ts',
          title: 'Create a release',
          code: "await client.releases.create('org', 'proj', { version: '1.0.0' })",
        },
      ],
      since: '0.4.0',
    })
    expect(proseSection.bodyMarkdown).toBe(
      'Call `releases.create` to cut a release.'
    )
  })

  it('writes nothing when collecting the same typedoc snapshot twice', async () => {
    const db = database(),
      input = typedocSnapshot()
    await collectReference('organization', 'project', { snapshot: input })
    vi.clearAllMocks()
    const result = await collectReference('organization', 'project', {
      snapshot: input,
    })
    expect(result).toEqual({
      data: {
        object: 'projects.docs-collection',
        pageKey: db.pages[0]!.key,
        sectionId: db.sections[0]!.id,
        refreshed: false,
        fingerprint: input.fingerprint,
        warnings: [],
        pagesCreated: 0,
      },
      error: null,
    })
    for (const write of [
      db.docsPage.create,
      db.docsPage.update,
      db.docsSection.create,
      db.docsSection.update,
      db.docsGeneratedSource.upsert,
      db.docsRevision.create,
      db.docsPageRelease.create,
      db.docsSearchDocument.create,
      db.docsSearchDocument.deleteMany,
      db.docsCollectorSnapshot.upsert,
      db.softwareEntity.update,
    ])
      expect(write).not.toHaveBeenCalled()
  })

  it('refuses a typedoc snapshot with an unowned source path', async () => {
    const db = database(),
      input = typedocSnapshot()
    input.payload.resources[0]!.methods[0]!.source =
      'unowned/src/resources/releases.ts'
    const result = await collectReference('organization', 'project', {
      snapshot: typedocSnapshot({ payload: input.payload }),
    })
    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({
      code: 'projects/docs-unit-owner-not-found',
    })
    expect(db.docsPage.create).not.toHaveBeenCalled()
  })
})

type SchemaCollectorSnapshot = Extract<
  DocsCollectorSnapshot,
  { collectorKey: 'schema' }
>

function schemaSnapshot(
  overrides: Partial<SchemaCollectorSnapshot> = {}
): SchemaCollectorSnapshot {
  const payload: SchemaCollectorSnapshot['payload'] = overrides.payload ?? {
    dialect: 'prisma',
    models: [
      {
        name: 'SoftwareEntity',
        table: 'projects_software_entities',
        fields: [
          {
            name: 'id',
            type: 'String',
            nullable: false,
            list: false,
            default: 'cuid()',
            attributes: ['@id', '@default(cuid())'],
          },
          {
            name: 'parentEntityId',
            type: 'String',
            nullable: true,
            list: false,
            default: null,
            attributes: ['@map("parent_entity_id")', '@db.VarChar(36)'],
          },
        ],
        relations: [
          { field: 'project', target: 'Project', onDelete: 'Cascade' },
        ],
        indexes: [
          { kind: 'id', fields: ['id'] },
          { kind: 'unique', fields: ['tenantId', 'projectId', 'key'] },
        ],
      },
    ],
  }
  return {
    collectorKey: 'schema',
    collectorVersion: '1',
    sourceId: 'source',
    sourcePath: 'apps/api/prisma/schema/software.prisma',
    trust: 'client-observed',
    observedRevision: null,
    collectedAt: 100,
    ...overrides,
    payload,
    fingerprint:
      overrides.fingerprint ??
      fingerprintJsonContract('collector-snapshot', payload).fingerprint,
  }
}

describe('schema generated references', () => {
  it('creates data-model pages and data-model entities under the container entity', async () => {
    const db = database(),
      input = schemaSnapshot()
    const result = await collectReference('organization', 'project', {
      snapshot: input,
    })
    expect(result).toEqual({
      data: {
        object: 'projects.docs-collection',
        pageKey: db.pages[0]!.key,
        sectionId: db.sections[0]!.id,
        refreshed: true,
        fingerprint: input.fingerprint,
        warnings: [],
        pagesCreated: 1,
      },
      error: null,
    })
    expect(db.createdEntities).toHaveLength(1)
    expect(db.createdEntities[0]).toMatchObject({
      kind: 'data-model',
      profile: 'data-model',
      name: 'SoftwareEntity',
      parentEntityId: 'api-owner',
    })
    expect(
      db.pages.map((p) => [p.unitKey, p.entityId, p.unitKind, p.unitStatus])
    ).toEqual([
      [
        'data-model:apps/api/SoftwareEntity',
        db.createdEntities[0]!.id,
        'data-model',
        'draft',
      ],
    ])

    const fieldsSection = db.sections.find(
      (s) => s.pageId === db.pages[0]!.id && s.key === 'fields'
    )!
    expect(JSON.parse(String(fieldsSection.bodyMarkdown).slice(8, -4))).toEqual(
      {
        name: 'SoftwareEntity',
        table: 'projects_software_entities',
        fields: [
          {
            name: 'id',
            type: 'String',
            required: true,
            nullable: false,
            list: false,
            default: 'cuid()',
            attributes: ['@id', '@default(cuid())'],
          },
          {
            name: 'parentEntityId',
            type: 'String',
            required: false,
            nullable: true,
            list: false,
            default: null,
            attributes: ['@map("parent_entity_id")', '@db.VarChar(36)'],
          },
        ],
        relations: [
          { field: 'project', target: 'Project', onDelete: 'Cascade' },
        ],
        indexes: ['id(id)', 'unique(tenantId, projectId, key)'],
        constraints: [
          'id(id)',
          'unique(tenantId, projectId, key)',
          'project -> Project (onDelete: Cascade)',
        ],
      }
    )
  })

  it('preserves an agent-written invariant and prose when refreshing a model', async () => {
    const db = database(),
      first = schemaSnapshot()
    await collectReference('organization', 'project', { snapshot: first })

    const modelPage = db.pages[0]!
    const fieldsSection = db.sections.find(
      (s) => s.pageId === modelPage.id && s.key === 'fields'
    )!
    const currentFields = JSON.parse(
      String(fieldsSection.bodyMarkdown).slice(8, -4)
    )
    const docsWriteFields = {
      ...currentFields,
      description: 'Canonical software map entity for a project.',
      owner: 'software-map',
      invariants: [
        'parentEntityId must reference an entity in the same tenant and project.',
      ],
      lifecycle: 'Archived via archivedAt timestamp; never hard-deleted.',
    }
    fieldsSection.bodyMarkdown =
      '```json\n' + JSON.stringify(docsWriteFields, null, 2) + '\n```'
    fieldsSection.owner = 'authored'
    const constraintsProse = db.sections.find(
      (s) => s.pageId === modelPage.id && s.title === 'Constraints'
    )!
    constraintsProse.bodyMarkdown =
      'Entities cannot form cycles in `parentEntityId`.'

    const nextPayload = structuredClone(first.payload)
    nextPayload.models[0]!.fields.push({
      name: 'status',
      type: 'String',
      nullable: false,
      list: false,
      default: 'active',
      attributes: ['@default("active")'],
    })
    const second = schemaSnapshot({ payload: nextPayload, collectedAt: 101 })

    const result = await collectReference('organization', 'project', {
      snapshot: second,
    })
    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({ refreshed: true, pagesCreated: 0 })

    const refreshedFields = JSON.parse(
      String(fieldsSection.bodyMarkdown).slice(8, -4)
    )
    expect(refreshedFields.fields).toHaveLength(3)
    expect(refreshedFields.description).toBe(
      'Canonical software map entity for a project.'
    )
    expect(refreshedFields.owner).toBe('software-map')
    expect(refreshedFields.invariants).toEqual([
      'parentEntityId must reference an entity in the same tenant and project.',
    ])
    expect(refreshedFields.lifecycle).toBe(
      'Archived via archivedAt timestamp; never hard-deleted.'
    )
    expect(constraintsProse.bodyMarkdown).toBe(
      'Entities cannot form cycles in `parentEntityId`.'
    )
  })

  it('writes nothing when collecting the same schema snapshot twice', async () => {
    const db = database(),
      input = schemaSnapshot()
    await collectReference('organization', 'project', { snapshot: input })
    vi.clearAllMocks()
    const result = await collectReference('organization', 'project', {
      snapshot: input,
    })
    expect(result).toEqual({
      data: {
        object: 'projects.docs-collection',
        pageKey: db.pages[0]!.key,
        sectionId: db.sections[0]!.id,
        refreshed: false,
        fingerprint: input.fingerprint,
        warnings: [],
        pagesCreated: 0,
      },
      error: null,
    })
    for (const write of [
      db.docsPage.create,
      db.docsPage.update,
      db.docsSection.create,
      db.docsSection.update,
      db.docsGeneratedSource.upsert,
      db.docsRevision.create,
      db.docsPageRelease.create,
      db.docsSearchDocument.create,
      db.docsSearchDocument.deleteMany,
      db.docsCollectorSnapshot.upsert,
      db.softwareEntity.upsert,
      db.softwareEntity.update,
    ])
      expect(write).not.toHaveBeenCalled()
  })

  it('rejects collecting a schema snapshot into an archived data-model page', async () => {
    const db = database()
    const first = schemaSnapshot()
    await collectReference('organization', 'project', { snapshot: first })
    db.pages[0]!.archivedAt = new Date('2026-11-18T18:20:00.000Z')
    vi.clearAllMocks()

    const nextPayload = structuredClone(first.payload)
    nextPayload.models[0]!.fields.push({
      name: 'archivedCheck',
      type: 'String',
      nullable: true,
      list: false,
      default: null,
      attributes: [],
    })
    const next = schemaSnapshot({ payload: nextPayload, collectedAt: 102 })
    const result = await collectReference('organization', 'project', {
      snapshot: next,
    })
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/docs-section-conflict')
    expect(db.docsPage.update).not.toHaveBeenCalled()
  })
})

type McpToolsCollectorSnapshot = Extract<
  DocsCollectorSnapshot,
  { collectorKey: 'mcp-tools' }
>

function mcpToolsSnapshot(
  overrides: Partial<McpToolsCollectorSnapshot> = {}
): McpToolsCollectorSnapshot {
  const payload: McpToolsCollectorSnapshot['payload'] = overrides.payload ?? {
    tools: [
      {
        name: 'docs_check',
        description: 'Check docs requirements.',
        inputSchema: {
          type: 'object',
          properties: { paths: { type: 'array' } },
          required: ['paths'],
        },
        outputSchema: { type: 'object' },
      },
      {
        name: 'docs_write',
        description: 'Write documentation units.',
        inputSchema: {
          type: 'object',
          properties: { units: { type: 'array' } },
          required: ['units'],
        },
        outputSchema: { type: 'object' },
      },
      {
        name: 'issue_create',
        description: 'Create an issue.',
        inputSchema: {
          type: 'object',
          properties: { title: { type: 'string' } },
          required: ['title'],
        },
        outputSchema: { type: 'object' },
      },
    ],
  }
  return {
    collectorKey: 'mcp-tools',
    collectorVersion: '1',
    sourceId: 'source',
    sourcePath: 'mcp/tools.json',
    trust: 'client-observed',
    observedRevision: null,
    collectedAt: 100,
    ...overrides,
    payload,
    fingerprint:
      overrides.fingerprint ??
      fingerprintJsonContract('collector-snapshot', payload).fingerprint,
  }
}

describe('mcp-tools generated references', () => {
  it('collects a snapshot of three tools into one page in the mcp-tools set and builds a menu with three anchored items in their groups', async () => {
    const db = database()
    const mcpEntity = {
      id: 'mcp-entity',
      key: 'mcp-tools',
      name: 'MCP tools',
      kind: 'subsystem',
      parentEntityId: null,
      summary: 'The documented MCP tool registry.',
    }
    mocks.software.findEntityByKey.mockResolvedValue(null)
    mocks.software.upsertSoftwareEntity.mockResolvedValue({
      data: mcpEntity,
      error: null,
    })
    mocks.software.findEntityById.mockResolvedValue(mcpEntity)

    const input = mcpToolsSnapshot()
    const result = await collectReference('organization', 'project', {
      snapshot: input,
    })

    const mcpPage = db.pages.find((p) => p.key === 'api/mcp-tools')!
    const mcpSection = db.sections.find(
      (s) => s.pageId === mcpPage.id && s.key === 'mcp-tool-registry'
    )!
    expect(result).toEqual({
      data: {
        object: 'projects.docs-collection',
        pageKey: 'api/mcp-tools',
        sectionId: mcpSection.id,
        refreshed: true,
        fingerprint: input.fingerprint,
        warnings: [],
        pagesCreated: 2,
      },
      error: null,
    })
    expect(mcpSection.owner).toBe('generated-tool-registry')
    // Generated pages join the publication of their generator (D02).
    const apiParent = db.pages.find((p) => p.key === 'api')!
    const publicationKind = (id: unknown) =>
      db.publications.find((row) => row.id === id)?.kind
    expect(publicationKind(mcpPage.publicationId)).toBe('mcp-tools')
    expect(publicationKind(apiParent.publicationId)).toBe('api-reference')
    expect(
      db.publications.find((row) => row.kind === 'mcp-tools')
    ).toMatchObject({ title: '876 Projects MCP tools', slug: 'mcp-tools' })

    const genSource = db.generated.find((g) => g.sectionId === mcpSection.id)!
    expect(genSource.rendererKey).toBe('mcp-tool-registry')

    const generator = generatorForSections([
      {
        owner: String(mcpSection.owner),
        generatedSource: { rendererKey: String(genSource.rendererKey) },
      },
    ])
    expect(generator).toBe('mcp-tool-registry')

    const catalogPage = {
      id: mcpPage.id,
      key: String(mcpPage.key),
      title: String(mcpPage.title),
      summary: String(mcpPage.summary ?? ''),
      entityId: String(mcpPage.entityId),
      unitKind: null,
      generator,
      parentPageId: String(mcpPage.parentPageId ?? ''),
      navigationOrder: null,
      fields: {},
      snapshot: {
        mcpTools: mcpToolsFrom(genSource.snapshotJson) ?? undefined,
      },
    }
    const placer = createPlacer([mcpEntity])
    expect(placer.place(catalogPage).setKey).toBe('mcp-tools')

    const setMenu = buildSetMenu({
      entities: [mcpEntity],
      product: null,
      setKey: 'mcp-tools',
      pages: [catalogPage],
      categoryGroups: [],
    })
    expect(setMenu.groups).toEqual([
      {
        key: 'docs',
        title: 'Docs',
        items: [
          expect.objectContaining({
            pageId: mcpPage.id,
            pageKey: 'api/mcp-tools',
            title: 'docs_check',
            summary: 'Check docs requirements.',
            anchor: 'docs_check',
          }),
          expect.objectContaining({
            pageId: mcpPage.id,
            pageKey: 'api/mcp-tools',
            title: 'docs_write',
            summary: 'Write documentation units.',
            anchor: 'docs_write',
          }),
        ],
      },
      {
        key: 'issue',
        title: 'Issue',
        items: [
          expect.objectContaining({
            pageId: mcpPage.id,
            pageKey: 'api/mcp-tools',
            title: 'issue_create',
            summary: 'Create an issue.',
            anchor: 'issue_create',
          }),
        ],
      },
    ])
  })

  it('changes nothing when collecting the same mcp-tools snapshot twice', async () => {
    const db = database()
    const mcpEntity = {
      id: 'mcp-entity',
      key: 'mcp-tools',
      name: 'MCP tools',
      kind: 'subsystem',
      parentEntityId: null,
      summary: 'The documented MCP tool registry.',
    }
    mocks.software.findEntityByKey.mockResolvedValue(mcpEntity)
    mocks.software.findEntityById.mockResolvedValue(mcpEntity)

    const input = mcpToolsSnapshot()
    await collectReference('organization', 'project', { snapshot: input })
    vi.clearAllMocks()
    mocks.tenants.resolveTenant.mockResolvedValue({ id: 'tenant' })
    mocks.projects.resolveProject.mockResolvedValue({ id: 'project' })
    mocks.software.findProjectSource.mockResolvedValue({
      id: 'source',
      key: 'repository',
    })
    mocks.software.findEntityByKey.mockResolvedValue(mcpEntity)

    const second = await collectReference('organization', 'project', {
      snapshot: input,
    })
    const mcpPage = db.pages.find((p) => p.key === 'api/mcp-tools')!
    const mcpSection = db.sections.find(
      (s) => s.pageId === mcpPage.id && s.key === 'mcp-tool-registry'
    )!
    expect(second).toEqual({
      data: {
        object: 'projects.docs-collection',
        pageKey: 'api/mcp-tools',
        sectionId: mcpSection.id,
        refreshed: false,
        fingerprint: input.fingerprint,
        warnings: [],
        pagesCreated: 0,
      },
      error: null,
    })
    for (const write of [
      db.docsPage.create,
      db.docsPage.update,
      db.docsSection.create,
      db.docsSection.update,
      db.docsGeneratedSource.upsert,
      db.docsRevision.create,
      db.docsPageRelease.create,
      db.docsSearchDocument.create,
      db.docsSearchDocument.deleteMany,
      db.docsCollectorSnapshot.upsert,
    ])
      expect(write).not.toHaveBeenCalled()
  })
})
