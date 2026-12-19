import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { generateId } from '../../../platform/ids.js'

function formatFieldsMarkdown(fields: Record<string, unknown>): string {
  return '```json\n' + JSON.stringify(fields, null, 2) + '\n```'
}

const useRealDb = process.env.PROJECTS_DOCS_DB_TESTS === '1'

const store = vi.hoisted(() => {
  type Row = Record<string, unknown> & {
    id?: string
    key?: string
    bindingId?: string
    pageId?: string
    position?: number
    createdAt?: bigint | number
    order?: number
    pageId_key?: { pageId?: string; key?: string }
  }
  const entities = new Map<string, Row>()
  const bindings = new Map<string, Row>()
  const bindingLinks = new Map<string, Row>()
  const pages = new Map<string, Row>()
  const sections = new Map<string, Row>()
  const configs = new Map<string, Row>()

  function matchesWhere(row: Row, where: Row | undefined): boolean {
    if (!where) return true
    for (const [key, cond] of Object.entries(where)) {
      if (cond === undefined) continue
      if (key === 'binding') {
        const b = bindings.get(String(row.bindingId ?? ''))
        if (!b || !matchesWhere(b, cond as Row)) return false
        continue
      }
      if (key === 'page') {
        const p = pages.get(String(row.pageId ?? ''))
        if (!p || !matchesWhere(p, cond as Row)) return false
        continue
      }
      const val = row[key]
      if (cond && typeof cond === 'object' && !Array.isArray(cond)) {
        const condObj = cond as Record<string, unknown>
        if ('in' in condObj && Array.isArray(condObj.in)) {
          if (!condObj.in.includes(val)) return false
        }
        if ('not' in condObj) {
          if (val === condObj.not) return false
        }
      } else if (val !== cond) {
        return false
      }
    }
    return true
  }

  return {
    reset() {
      entities.clear()
      bindings.clear()
      bindingLinks.clear()
      pages.clear()
      sections.clear()
      configs.clear()
    },
    prisma: {
      tenant: {
        create: async ({ data }: { data: Row }) => data,
        delete: async () => ({}),
      },
      project: {
        create: async ({ data }: { data: Row }) => data,
      },
      softwareEntity: {
        create: async ({ data }: { data: Row }) => {
          const row = {
            aliases: [],
            summary: null,
            lifecycle: 'active',
            docDepth: 'stub',
            reviewState: 'accepted',
            origin: 'agent',
            evidenceSource: 'repository',
            confidence: 'high',
            verificationState: 'verified',
            parentEntityId: null,
            docPageId: null,
            attributes: null,
            clientVisible: false,
            revision: 1,
            archivedAt: null,
            ...data,
          }
          entities.set(String(row.id), row)
          return row
        },
        update: async ({ where, data }: { where: Row; data: Row }) => {
          const id = String(where.id)
          const existing = entities.get(id)
          if (!existing) throw new Error(`Entity not found: ${id}`)
          const updated = { ...existing, ...data }
          entities.set(id, updated)
          return updated
        },
        updateMany: async ({ where, data }: { where: Row; data: Row }) => {
          let count = 0
          for (const [id, row] of entities.entries()) {
            if (matchesWhere(row, where)) {
              entities.set(id, { ...row, ...data })
              count += 1
            }
          }
          return { count }
        },
        findMany: async ({
          where,
          take,
        }: {
          where?: Row
          take?: number
        } = {}) => {
          const matched = [...entities.values()]
            .filter((row) => matchesWhere(row, where))
            .sort(
              (a, b) =>
                String(a.key).localeCompare(String(b.key)) ||
                String(a.id).localeCompare(String(b.id))
            )
          return typeof take === 'number' ? matched.slice(0, take) : matched
        },
        groupBy: async ({ by, where }: { by: string[]; where?: Row }) => {
          const field = by[0]!
          const counts = new Map<unknown, number>()
          for (const row of entities.values()) {
            if (!matchesWhere(row, where)) continue
            counts.set(row[field], (counts.get(row[field]) ?? 0) + 1)
          }
          return [...counts.entries()].map(([value, count]) => ({
            [field]: value,
            _count: { _all: count },
          }))
        },
      },
      softwareBinding: {
        create: async ({ data }: { data: Row }) => {
          const row = {
            repositoryId: null,
            symbolName: null,
            contractFingerprint: null,
            fingerprintType: null,
            fingerprintSource: null,
            ...data,
          }
          bindings.set(String(row.id), row)
          return row
        },
      },
      softwareBindingLink: {
        create: async ({ data }: { data: Row }) => {
          const row = {
            position: 0,
            freshness: 'fresh',
            ...data,
          }
          bindingLinks.set(String(row.id), row)
          return row
        },
        findMany: async ({ where }: { where?: Row } = {}) => {
          return [...bindingLinks.values()]
            .filter((row) => matchesWhere(row, where))
            .sort(
              (a, b) =>
                Number(a.position ?? 0) - Number(b.position ?? 0) ||
                Number(a.createdAt ?? 0) - Number(b.createdAt ?? 0)
            )
            .map((row) => ({
              ...row,
              binding: bindings.get(String(row.bindingId ?? '')) ?? {
                locator: '',
              },
            }))
        },
      },
      docsPage: {
        create: async ({ data }: { data: Row }) => {
          const row = {
            summary: null,
            entityId: null,
            parentPageId: null,
            navigationOrder: null,
            publishedRevisionId: null,
            unitKey: null,
            unitKind: null,
            unitStatus: null,
            sourceAnchors: [],
            lifecycle: 'active',
            archivedAt: null,
            ...data,
          }
          pages.set(String(row.id), row)
          return row
        },
        update: async ({ where, data }: { where: Row; data: Row }) => {
          const id = String(where.id)
          const existing = pages.get(id)
          if (!existing) throw new Error(`Page not found: ${id}`)
          const updated = { ...existing, ...data }
          pages.set(id, updated)
          return updated
        },
        count: async ({ where }: { where?: Row } = {}) => {
          return [...pages.values()].filter((row) => matchesWhere(row, where))
            .length
        },
        findMany: async ({ where }: { where?: Row } = {}) => {
          return [...pages.values()]
            .filter((row) => matchesWhere(row, where))
            .map((row) => {
              const pageSections = [...sections.values()]
                .filter((sec) => sec.pageId === row.id)
                .sort((a, b) => Number(a.order ?? 0) - Number(b.order ?? 0))
              return {
                ...row,
                sections: pageSections,
              }
            })
        },
      },
      docsSection: {
        create: async ({ data }: { data: Row }) => {
          const row = {
            possiblyStale: false,
            ...data,
          }
          sections.set(String(row.id), row)
          return row
        },
        upsert: async ({
          where,
          create,
          update,
        }: {
          where: Row
          create: Row
          update: Row
        }) => {
          const pageKey = where.pageId_key
          const existing = [...sections.values()].find(
            (sec) => sec.pageId === pageKey?.pageId && sec.key === pageKey?.key
          )
          if (existing) {
            const updated = { ...existing, ...update }
            sections.set(String(existing.id), updated)
            return updated
          }
          const created = { possiblyStale: false, ...create }
          sections.set(String(created.id), created)
          return created
        },
        findMany: async ({ where }: { where?: Row } = {}) => {
          return [...sections.values()]
            .filter((row) => matchesWhere(row, where))
            .map((row) => ({
              ...row,
              page: pages.get(String(row.pageId ?? '')) ?? { entityId: null },
            }))
        },
      },
      // No stored documentation policy: the built-in default applies.
      docsPolicy: { findMany: async () => [] },
      docsProjectConfig: {
        findFirst: async ({ where }: { where?: Row } = {}) => {
          for (const row of configs.values()) {
            if (matchesWhere(row, where)) return row
          }
          return null
        },
      },
      preference: {
        findMany: async () => [],
      },
      tenantRecord: {
        findUnique: async () => null,
      },
    },
  }
})

vi.mock('../../../db/index.js', async (importOriginal) => {
  if (useRealDb) {
    return await importOriginal<typeof import('../../../db/index.js')>()
  }
  return { prisma: store.prisma }
})

const { prisma } = await import('../../../db/index.js')
const { computeDocsGaps, deriveEntityDocDepth } =
  await import('../docs.gaps.js')
const { getProjectDocsCoverage } = await import('../docs.coverage.js')

describe('docs.gaps', () => {
  const now = BigInt(Math.floor(Date.now() / 1000))
  const tenantIds: string[] = []

  async function createScope() {
    const tenantId = generateId('tenant')
    const projectId = generateId('project')
    const suffix = tenantId.slice(-8)
    tenantIds.push(tenantId)
    await prisma.tenant.create({
      data: {
        id: tenantId,
        organizationId: `org_gaps_${suffix}`,
        slug: `gaps-${suffix}`,
        name: 'Gaps Test Tenant',
        createdAt: now,
        updatedAt: now,
      },
    })
    await prisma.project.create({
      data: {
        id: projectId,
        tenantId,
        key: `GAPS${suffix.slice(-4).toUpperCase()}`,
        name: 'Gaps Test Project',
        status: 'active',
        createdBy: 'usr_gaps_test',
        createdAt: now,
        updatedAt: now,
      },
    })
    return { tenantId, projectId }
  }

  async function bindPath(
    tenantId: string,
    projectId: string,
    entityId: string,
    locator: string,
    position = 0
  ) {
    const bindingId = generateId('softwareBinding')
    await prisma.softwareBinding.create({
      data: {
        id: bindingId,
        tenantId,
        kind: 'path',
        locator,
        identityKey: `path:${entityId}:${locator}`,
        evidenceSource: 'repository',
        confidence: 'high',
        verificationState: 'verified',
        createdAt: now,
        updatedAt: now,
      },
    })
    await prisma.softwareBindingLink.create({
      data: {
        id: generateId('softwareBindingLink'),
        tenantId,
        projectId,
        bindingId,
        ownerType: 'software-entity',
        ownerId: entityId,
        role: 'implementation',
        position,
        evidenceSource: 'repository',
        confidence: 'high',
        verificationState: 'confirmed',
        freshness: 'fresh',
        createdAt: now,
        updatedAt: now,
      },
    })
  }

  beforeAll(() => {
    if (!useRealDb) store.reset()
  })

  afterAll(async () => {
    if (useRealDb) {
      for (const id of tenantIds) {
        await prisma.tenant.delete({ where: { id } }).catch(() => {})
      }
    } else {
      store.reset()
    }
  })

  it('computes overview + endpoint gaps at standard and only overview at basic for an application with one bound route file', async () => {
    const { tenantId, projectId } = await createScope()
    const appEntity = await prisma.softwareEntity.create({
      data: {
        id: generateId('softwareEntity'),
        tenantId,
        projectId,
        key: 'billing-app',
        name: 'Billing App',
        kind: 'application',
        profile: 'application-container',
        createdAt: now,
        updatedAt: now,
      },
    })
    await bindPath(
      tenantId,
      projectId,
      appEntity.id,
      'apps/billing/src/customers.routes.ts'
    )

    const atStandard = await computeDocsGaps({
      tenantId,
      projectId,
      entityId: appEntity.id,
      depth: 'standard',
      limit: 50,
    })
    expect(atStandard.unbound).toEqual([])
    expect(atStandard.totals).toEqual({
      missing: 2,
      stub: 0,
      stale: 0,
      incomplete: 0,
      ok: 0,
    })
    expect(
      atStandard.gaps.map((g) => ({ kind: g.kind, state: g.state }))
    ).toEqual([
      { kind: 'endpoint', state: 'missing' },
      { kind: 'overview', state: 'missing' },
    ])

    const atBasic = await computeDocsGaps({
      tenantId,
      projectId,
      entityId: appEntity.id,
      depth: 'basic',
      limit: 50,
    })
    expect(atBasic.totals).toEqual({
      missing: 1,
      stub: 0,
      stale: 0,
      incomplete: 0,
      ok: 0,
    })
    expect(atBasic.gaps).toHaveLength(1)
    expect(atBasic.gaps[0]).toMatchObject({
      entityId: appEntity.id,
      entityKey: 'billing-app',
      entityName: 'Billing App',
      kind: 'overview',
      state: 'missing',
      unitKey: null,
    })
    expect(atBasic.gaps[0]?.reason.length).toBeGreaterThan(0)
    expect(
      atStandard.gaps.every(
        (g) => g.entityName === 'Billing App' && g.reason.length > 0
      )
    ).toBe(true)
  })

  it('marks a draft endpoint page without required fields as incomplete with the missing field names', async () => {
    const { tenantId, projectId } = await createScope()
    const appEntity = await prisma.softwareEntity.create({
      data: {
        id: generateId('softwareEntity'),
        tenantId,
        projectId,
        key: 'orders-app',
        name: 'Orders App',
        kind: 'application',
        profile: 'application-container',
        createdAt: now,
        updatedAt: now,
      },
    })
    await bindPath(
      tenantId,
      projectId,
      appEntity.id,
      'apps/orders/src/orders.routes.ts'
    )

    const endpointPage = await prisma.docsPage.create({
      data: {
        id: generateId('docsPage'),
        tenantId,
        projectId,
        entityId: appEntity.id,
        key: 'endpoint-orders',
        unitKey: 'endpoint:./orders',
        unitKind: 'endpoint',
        unitStatus: 'draft',
        title: 'Orders Endpoint',
        mode: 'reference',
        audience: 'developer',
        visibility: 'internal',
        lifecycle: 'active',
        sourceAnchors: [{ path: 'apps/orders/src/orders.routes.ts' }],
        createdAt: now,
        updatedAt: now,
      },
    })
    await prisma.docsSection.create({
      data: {
        id: generateId('docsSection'),
        tenantId,
        projectId,
        pageId: endpointPage.id,
        key: 'fields',
        title: 'Fields',
        order: 0,
        owner: 'authored',
        bodyMarkdown: formatFieldsMarkdown({
          method: 'POST',
          path: '/v1/orders',
        }),
        visibility: 'internal',
        version: 1,
        createdAt: now,
        updatedAt: now,
      },
    })

    const withIncompleteEndpoint = await computeDocsGaps({
      tenantId,
      projectId,
      entityId: appEntity.id,
      depth: 'standard',
      limit: 50,
    })
    const endpointGap = withIncompleteEndpoint.gaps.find(
      (g) => g.kind === 'endpoint'
    )
    expect(endpointGap).toBeDefined()
    expect(endpointGap?.state).toBe('incomplete')
    expect(endpointGap?.missingFields).toEqual(
      expect.arrayContaining([
        'auth',
        'permissions',
        'dataScope',
        'params',
        'requestBody',
        'responses',
        'errors',
        'sideEffects',
      ])
    )
  })

  it('returns empty gaps, totals.ok = 2, and deriveEntityDocDepth = documented after both pages are complete', async () => {
    const { tenantId, projectId } = await createScope()
    const appEntity = await prisma.softwareEntity.create({
      data: {
        id: generateId('softwareEntity'),
        tenantId,
        projectId,
        key: 'complete-app',
        name: 'Complete App',
        kind: 'application',
        profile: 'application-container',
        createdAt: now,
        updatedAt: now,
      },
    })
    await bindPath(
      tenantId,
      projectId,
      appEntity.id,
      'apps/orders/src/orders.routes.ts'
    )

    const endpointPage = await prisma.docsPage.create({
      data: {
        id: generateId('docsPage'),
        tenantId,
        projectId,
        entityId: appEntity.id,
        key: 'endpoint-orders-complete',
        unitKey: 'endpoint:./orders',
        unitKind: 'endpoint',
        unitStatus: 'verified',
        title: 'Orders Endpoint',
        mode: 'reference',
        audience: 'developer',
        visibility: 'internal',
        lifecycle: 'active',
        sourceAnchors: [{ path: 'apps/orders/src/orders.routes.ts' }],
        createdAt: now,
        updatedAt: now,
      },
    })
    await prisma.docsSection.create({
      data: {
        id: generateId('docsSection'),
        tenantId,
        projectId,
        pageId: endpointPage.id,
        key: 'fields',
        title: 'Fields',
        order: 0,
        owner: 'authored',
        bodyMarkdown: formatFieldsMarkdown({
          method: 'POST',
          path: '/v1/orders',
          auth: 'Bearer token',
          permissions: ['orders.write'],
          dataScope: 'organization',
          params: ['organizationId'],
          requestBody: 'OrderCreateInput',
          responses: { 201: 'Order' },
          errors: ['projects/invalid-request'],
          sideEffects: ['Creates order record'],
        }),
        visibility: 'internal',
        version: 1,
        createdAt: now,
        updatedAt: now,
      },
    })

    const overviewPage = await prisma.docsPage.create({
      data: {
        id: generateId('docsPage'),
        tenantId,
        projectId,
        entityId: appEntity.id,
        key: 'overview-orders-app',
        unitKey: 'overview:./complete-app',
        unitKind: 'overview',
        unitStatus: 'verified',
        title: 'Orders App Overview',
        mode: 'overview',
        audience: 'developer',
        visibility: 'internal',
        lifecycle: 'active',
        sourceAnchors: [{ path: 'apps/orders/src/orders.routes.ts' }],
        createdAt: now,
        updatedAt: now,
      },
    })
    await prisma.docsSection.create({
      data: {
        id: generateId('docsSection'),
        tenantId,
        projectId,
        pageId: overviewPage.id,
        key: 'fields',
        title: 'Fields',
        order: 0,
        owner: 'authored',
        bodyMarkdown: formatFieldsMarkdown({
          purpose: 'Order processing application',
          type: 'service-api',
          owners: ['commerce'],
          users: ['merchants'],
          entryPoints: ['apps/orders/src/orders.routes.ts'],
          capabilities: ['order-creation'],
          parts: ['orders-router'],
          dependsOn: ['postgres'],
          ownsData: ['orders'],
          quickstart: 'pnpm --filter orders dev',
          runLocally: ['pnpm --filter orders dev'],
          boundaries: ['Does not process payments directly'],
        }),
        visibility: 'internal',
        version: 1,
        createdAt: now,
        updatedAt: now,
      },
    })

    const afterComplete = await computeDocsGaps({
      tenantId,
      projectId,
      entityId: appEntity.id,
      depth: 'standard',
      limit: 50,
    })
    expect(afterComplete.gaps).toEqual([])
    expect(afterComplete.totals.ok).toBe(2)
    expect(deriveEntityDocDepth(afterComplete.gaps, true)).toBe('documented')
  })

  it('places an entity with no source binding in unbound and contributes no gaps', async () => {
    const { tenantId, projectId } = await createScope()
    const unboundEntity = await prisma.softwareEntity.create({
      data: {
        id: generateId('softwareEntity'),
        tenantId,
        projectId,
        key: 'unbound-service',
        name: 'Unbound Service',
        kind: 'service',
        profile: 'application-container',
        createdAt: now,
        updatedAt: now,
      },
    })

    const result = await computeDocsGaps({
      tenantId,
      projectId,
      entityId: unboundEntity.id,
      depth: 'standard',
      limit: 50,
    })
    expect(result.unbound).toEqual([
      { entityId: unboundEntity.id, entityKey: 'unbound-service' },
    ])
    expect(result.gaps).toEqual([])
    expect(result.totals).toEqual({
      missing: 0,
      stub: 0,
      stale: 0,
      incomplete: 0,
      ok: 0,
    })
  })

  it('paginates 60 gaps with limit 50, returning hasMore: true and a cursor for the remaining 10', async () => {
    const { tenantId, projectId } = await createScope()
    const serviceEntity = await prisma.softwareEntity.create({
      data: {
        id: generateId('softwareEntity'),
        tenantId,
        projectId,
        key: 'bulk-api',
        name: 'Bulk API',
        kind: 'service',
        profile: 'application-container',
        createdAt: now,
        updatedAt: now,
      },
    })
    // 1 overview + 59 route endpoints = 60 gaps total
    for (let i = 1; i <= 59; i++) {
      const padded = String(i).padStart(2, '0')
      await bindPath(
        tenantId,
        projectId,
        serviceEntity.id,
        `apps/bulk-api/src/route-${padded}.routes.ts`,
        i
      )
    }

    const firstPage = await computeDocsGaps({
      tenantId,
      projectId,
      entityId: serviceEntity.id,
      depth: 'standard',
      limit: 50,
    })
    expect(firstPage.totals.missing).toBe(60)
    expect(firstPage.gaps).toHaveLength(50)
    expect(firstPage.hasMore).toBe(true)
    expect(firstPage.nextCursor).toBeTruthy()

    const secondPage = await computeDocsGaps({
      tenantId,
      projectId,
      entityId: serviceEntity.id,
      depth: 'standard',
      limit: 50,
      startingAfter: firstPage.nextCursor!,
    })
    expect(secondPage.gaps).toHaveLength(10)
    expect(secondPage.hasMore).toBe(false)
    expect(secondPage.nextCursor).toBeNull()

    const combinedKeys = [
      ...firstPage.gaps.map((g) => g.suggestedUnitKey),
      ...secondPage.gaps.map((g) => g.suggestedUnitKey),
    ]
    expect(new Set(combinedKeys).size).toBe(60)
  })

  it('keeps backfill queue order invariant when an entity is renamed to contain "live"', async () => {
    const { tenantId, projectId } = await createScope()
    // Higher open-obligation entity (overview + 2 routes = 3 missing gaps)
    const heavyEntity = await prisma.softwareEntity.create({
      data: {
        id: generateId('softwareEntity'),
        tenantId,
        projectId,
        key: 'zeta-service',
        name: 'Zeta Service',
        kind: 'service',
        profile: 'application-container',
        docDepth: 'stub',
        createdAt: now,
        updatedAt: now,
      },
    })
    await bindPath(
      tenantId,
      projectId,
      heavyEntity.id,
      'apps/zeta/src/one.routes.ts',
      0
    )
    await bindPath(
      tenantId,
      projectId,
      heavyEntity.id,
      'apps/zeta/src/two.routes.ts',
      1
    )

    // Lower open-obligation entity (overview only = 1 missing gap)
    const lightEntity = await prisma.softwareEntity.create({
      data: {
        id: generateId('softwareEntity'),
        tenantId,
        projectId,
        key: 'alpha-service',
        name: 'Alpha Service',
        kind: 'service',
        profile: 'application-container',
        docDepth: 'stub',
        createdAt: now,
        updatedAt: now,
      },
    })
    await bindPath(
      tenantId,
      projectId,
      lightEntity.id,
      'apps/alpha/src/index.ts',
      0
    )

    const beforeRename = await getProjectDocsCoverage(tenantId, projectId)
    expect(beforeRename.backfillQueue.map((e) => e.entityId)).toEqual([
      heavyEntity.id,
      lightEntity.id,
    ])

    // Rename lightEntity to contain "live" in both key and name
    await prisma.softwareEntity.update({
      where: { id: lightEntity.id },
      data: {
        key: 'live-alpha-service',
        name: 'Live Alpha Service',
      },
    })

    const afterRename = await getProjectDocsCoverage(tenantId, projectId)
    expect(afterRename.backfillQueue.map((e) => e.entityId)).toEqual([
      heavyEntity.id,
      lightEntity.id,
    ])
  })

  it('excludes archived pages when computing docs gaps', async () => {
    const { tenantId, projectId } = await createScope()
    const entity = await prisma.softwareEntity.create({
      data: {
        id: generateId('softwareEntity'),
        tenantId,
        projectId,
        key: 'archived-gap-service',
        name: 'Archived Gap Service',
        kind: 'service',
        profile: 'application-container',
        createdAt: now,
        updatedAt: now,
      },
    })
    await bindPath(
      tenantId,
      projectId,
      entity.id,
      'apps/archived/src/index.ts',
      0
    )
    const page = await prisma.docsPage.create({
      data: {
        id: generateId('docsPage'),
        tenantId,
        projectId,
        entityId: entity.id,
        key: 'overview-archived-gap-service',
        title: 'Archived Gap Service Overview',
        mode: 'overview',
        audience: 'developer',
        unitKey: 'overview:./archived-gap-service',
        unitKind: 'overview',
        unitStatus: 'verified',
        sourceAnchors: [{ path: 'apps/archived/src/index.ts' }],
        archivedAt: new Date('2026-11-18T18:20:00.000Z'),
        createdAt: now,
        updatedAt: now,
      },
    })
    await prisma.docsSection.create({
      data: {
        id: generateId('docsSection'),
        tenantId,
        projectId,
        pageId: page.id,
        key: 'fields',
        title: 'Fields',
        order: 0,
        owner: 'authored',
        bodyMarkdown: formatFieldsMarkdown({
          purpose: 'Service overview',
          type: 'service-api',
          owners: ['platform'],
          entryPoints: ['apps/archived/src/index.ts'],
          capabilities: ['archive'],
          dependsOn: [],
          runLocally: ['pnpm dev'],
        }),
        createdAt: now,
        updatedAt: now,
      },
    })

    const result = await computeDocsGaps({
      tenantId,
      projectId,
      entityId: entity.id,
      depth: 'basic',
      limit: 50,
    })
    expect(result.totals).toEqual({
      missing: 1,
      stub: 0,
      stale: 0,
      incomplete: 0,
      ok: 0,
    })
    expect(result.gaps).toEqual([
      expect.objectContaining({
        entityId: entity.id,
        kind: 'overview',
        state: 'missing',
      }),
    ])
  })
})
