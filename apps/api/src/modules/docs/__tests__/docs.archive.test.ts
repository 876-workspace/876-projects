import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  docsCatalogSchema,
  docsNavPageSchema,
  docsSetMenuSchema,
} from '@876/projects/contracts'
import { providers, setProvidersForTest } from '../../../providers/index.js'
import { SessionIdentityUnavailable } from '../../../platform/identity-unavailable.js'

type StoredPage = {
  id: string
  tenantId: string
  projectId: string
  key: string
  title: string
  summary: string | null
  entityId: string | null
  unitKind: string | null
  unitKey: string | null
  unitStatus: string | null
  sourceAnchors: unknown
  sourceReferences: string[]
  mode: string
  audience: string
  visibility: string
  lifecycle: string
  parentPageId: string | null
  navigationOrder: number | null
  publishedRevisionId: string | null
  structureVersion: number
  archivedAt: Date | null
  archivedBy: string | null
  createdAt: bigint
  updatedAt: bigint
}

type StoredRevision = {
  id: string
  tenantId: string
  projectId: string
  pageId: string
  state: string
}

type StoredEntity = {
  id: string
  tenantId: string
  projectId: string
  key: string
  name: string
  kind: string
  parentEntityId: string | null
  summary: string | null
  docDepth: string
  reviewState: string
  archivedAt: bigint | null
}

const state = vi.hoisted(() => {
  const store = {
    pages: [] as StoredPage[],
    revisions: [] as StoredRevision[],
    entities: [] as StoredEntity[],
    txLog: [] as string[],
  }

  function matchesWhere(
    row: Record<string, unknown>,
    where: Record<string, unknown> | undefined
  ): boolean {
    if (!where) return true
    for (const [key, condition] of Object.entries(where)) {
      if (condition === undefined) continue
      if (key === 'AND') {
        const list = Array.isArray(condition) ? condition : [condition]
        if (
          !list.every((entry) =>
            matchesWhere(row, entry as Record<string, unknown>)
          )
        )
          return false
        continue
      }
      if (key === 'OR') {
        const list = condition as Record<string, unknown>[]
        if (!list.some((entry) => matchesWhere(row, entry))) return false
        continue
      }
      if (key === 'NOT') {
        const list = Array.isArray(condition) ? condition : [condition]
        if (
          list.some((entry) =>
            matchesWhere(row, entry as Record<string, unknown>)
          )
        )
          return false
        continue
      }
      const value = row[key]
      if (condition === null) {
        if (value !== null && value !== undefined) return false
        continue
      }
      if (typeof condition === 'object' && !(condition instanceof Date)) {
        const op = condition as Record<string, unknown>
        if ('not' in op) {
          if (op.not === null) {
            if (value === null || value === undefined) return false
          } else if (value === op.not) {
            return false
          }
          continue
        }
        if ('in' in op && Array.isArray(op.in)) {
          if (!op.in.includes(value)) return false
          continue
        }
        if ('contains' in op && typeof op.contains === 'string') {
          if (typeof value !== 'string') return false
          if (!value.toLowerCase().includes(op.contains.toLowerCase()))
            return false
          continue
        }
        // Relation filter (e.g. `entity: { docDepth: ..., reviewState: ... }`)
        if (value && typeof value === 'object') {
          if (!matchesWhere(value as Record<string, unknown>, op)) return false
          continue
        }
        return false
      }
      if (value !== condition) return false
    }
    return true
  }

  function hydratePage(page: StoredPage) {
    const entity =
      store.entities.find((entry) => entry.id === page.entityId) ?? null
    return {
      ...page,
      entity,
      sections: [],
    }
  }

  function createMutationDelegates(prefix: 'prisma' | 'tx') {
    return {
      docsPage: {
        findMany: vi.fn(async (args?: { where?: Record<string, unknown> }) =>
          store.pages
            .map(hydratePage)
            .filter((row) => matchesWhere(row, args?.where))
        ),
        findFirst: vi.fn(async (args?: { where?: Record<string, unknown> }) => {
          const match = store.pages
            .map(hydratePage)
            .find((row) => matchesWhere(row, args?.where))
          return match ?? null
        }),
        updateMany: vi.fn(
          async (args: {
            where?: Record<string, unknown>
            data: Partial<StoredPage>
          }) => {
            store.txLog.push(`${prefix}.docsPage.updateMany`)
            let count = 0
            for (const page of store.pages) {
              if (matchesWhere(hydratePage(page), args.where)) {
                Object.assign(page, args.data)
                count += 1
              }
            }
            return { count }
          }
        ),
        deleteMany: vi.fn(async (args: { where?: Record<string, unknown> }) => {
          store.txLog.push(`${prefix}.docsPage.deleteMany`)
          const before = store.pages.length
          store.pages = store.pages.filter(
            (page) => !matchesWhere(hydratePage(page), args.where)
          )
          return { count: before - store.pages.length }
        }),
      },
      docsRevision: {
        findFirst: vi.fn(async () => null),
        findMany: vi.fn(async () => []),
        deleteMany: vi.fn(async (args: { where?: Record<string, unknown> }) => {
          store.txLog.push(`${prefix}.docsRevision.deleteMany`)
          const before = store.revisions.length
          store.revisions = store.revisions.filter(
            (revision) => !matchesWhere(revision, args.where)
          )
          return { count: before - store.revisions.length }
        }),
      },
    }
  }

  const rootDelegates = createMutationDelegates('prisma')
  const txDelegates = createMutationDelegates('tx')

  const sharedDelegates = {
    docsAlias: {
      findFirst: vi.fn(async () => null),
      findMany: vi.fn(async () => []),
    },
    docsSection: {
      findMany: vi.fn(async () => []),
    },
    docsSearchDocument: {
      findMany: vi.fn(async () => []),
    },
    softwareBindingLink: {
      findMany: vi.fn(async () => []),
    },
    softwareEntity: {
      findMany: vi.fn(async (args?: { where?: Record<string, unknown> }) =>
        store.entities.filter((entity) => matchesWhere(entity, args?.where))
      ),
      findFirst: vi.fn(async () => null),
    },
    softwareEntityRelation: {
      findMany: vi.fn(async () => []),
    },
    projectMember: {
      findFirst: vi.fn(async () => null as { id: string; role: string } | null),
    },
  }

  const tx = {
    ...txDelegates,
    ...sharedDelegates,
  }

  const prisma = {
    ...rootDelegates,
    ...sharedDelegates,
    $transaction: vi.fn(
      async <T>(callback: (client: typeof tx) => Promise<T>): Promise<T> => {
        const pagesSnapshot = structuredClone(store.pages)
        const revisionsSnapshot = structuredClone(store.revisions)
        store.txLog.push('tx.start')
        try {
          const result = await callback(tx)
          store.txLog.push('tx.end')
          return result
        } catch (error) {
          store.pages = pagesSnapshot
          store.revisions = revisionsSnapshot
          store.txLog.push('tx.rollback')
          throw error
        }
      }
    ),
  }

  return {
    store,
    prisma,
    tx,
    verify: vi.fn(),
    access: vi.fn(),
    people: vi.fn(),
  }
})

vi.mock('../../../db/index.js', () => ({ prisma: state.prisma }))
vi.mock('../../../platform/team-identity.js', () => ({
  loadCoreTeamPeople: state.people,
}))
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async () => ({ id: 'ten_1' })),
}))
vi.mock('../../projects/index.js', () => ({
  resolveProject: vi.fn(async (_tenantId: string, ref: string) =>
    ref === 'prj_1' || ref === 'PROJ'
      ? {
          id: 'prj_1',
          tenantId: 'ten_1',
          key: 'PROJ',
          name: 'Projects',
          description: null,
          visibility: 'organization',
        }
      : ref === 'prj_private'
        ? {
            id: 'prj_private',
            tenantId: 'ten_1',
            key: 'PRIV',
            name: 'Private',
            description: null,
            visibility: 'private',
          }
        : null
  ),
}))
vi.mock('../docs.project-config.js', () => ({
  getProjectConfig: vi.fn(async () => ({
    data: { categoryGroups: [] },
    error: null,
  })),
}))
vi.mock('../docs.approval.repository.js', () => ({
  pendingApproval: vi.fn(async () => null),
}))
vi.mock('../docs-team-authorization.js', () => ({
  docsTeamAuthorization:
    () => (_req: unknown, _res: unknown, next: () => void) =>
      next(),
}))

import { errorHandler } from '../../../http/error-handler.js'
import { completeProjectAccessPrisma } from '../../../test/project-access-prisma.js'
import { createDocsRouter } from '../docs.routes.js'
import * as archiveService from '../docs.archive.js'
import * as archiveRepository from '../docs.archive.repository.js'
import {
  buildCatalog,
  buildSetMenu,
  createPlacer,
  selectPlacedPages,
  type CatalogEntity,
  type CatalogMenuPage,
} from '../docs.catalog.js'

const BASE = '/v1/organizations/org_1/projects/prj_1/docs'
const PERSON_AUTH = { authorization: 'Bearer maintainer-session' }
const SERVICE_MAINTAINER = {
  'x-876-service-token': 'scoped-test-token',
  'x-actor-membership-id': 'mem_maintainer',
}
const SERVICE_READER = {
  'x-876-service-token': 'scoped-test-token',
  'x-actor-membership-id': 'mem_viewer',
}

function buildApp() {
  const app = express()
  app.use(express.json())
  app.use(
    '/v1/organizations/:organizationId/projects/:projectId/docs',
    createDocsRouter()
  )
  app.use(errorHandler)
  return app
}

function makePage(overrides: Partial<StoredPage> = {}): StoredPage {
  return {
    id: 'dpg_1',
    tenantId: 'ten_1',
    projectId: 'prj_1',
    key: 'guides/getting-started',
    title: 'Getting started',
    summary: 'Quickstart guide.',
    entityId: 'ent_api',
    unitKind: 'endpoint',
    unitKey: 'endpoint:apps/api/issues',
    unitStatus: 'verified',
    sourceAnchors: [],
    sourceReferences: [],
    mode: 'reference',
    audience: 'developer',
    visibility: 'internal',
    lifecycle: 'active',
    parentPageId: null,
    navigationOrder: 1,
    publishedRevisionId: 'drv_1',
    structureVersion: 1,
    archivedAt: null,
    archivedBy: null,
    createdAt: 100n,
    updatedAt: 100n,
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  completeProjectAccessPrisma(state.prisma, {
    organizationForTenant: (tenantId) =>
      tenantId === 'ten_1' ? 'org_1' : null,
  })
  state.store.txLog = []
  state.store.entities = [
    {
      id: 'ent_root',
      tenantId: 'ten_1',
      projectId: 'prj_1',
      key: 'root',
      name: 'Root',
      kind: 'application',
      parentEntityId: null,
      summary: null,
      docDepth: 'documented',
      reviewState: 'accepted',
      archivedAt: null,
    },
    {
      id: 'ent_api',
      tenantId: 'ten_1',
      projectId: 'prj_1',
      key: 'projects-api',
      name: 'Projects API',
      kind: 'service',
      parentEntityId: 'ent_root',
      summary: 'HTTP API',
      docDepth: 'documented',
      reviewState: 'accepted',
      archivedAt: null,
    },
  ]
  state.store.pages = [
    makePage({
      id: 'dpg_1',
      key: 'api/issues',
      title: 'Issues endpoint',
    }),
    makePage({
      id: 'dpg_2',
      key: 'api/runs',
      title: 'Runs endpoint',
      navigationOrder: 2,
      publishedRevisionId: 'drv_2',
    }),
    makePage({
      id: 'dpg_other_project',
      projectId: 'prj_other',
      key: 'api/foreign',
      title: 'Foreign endpoint',
      publishedRevisionId: 'drv_other',
    }),
  ]
  state.store.revisions = [
    {
      id: 'drv_1',
      tenantId: 'ten_1',
      projectId: 'prj_1',
      pageId: 'dpg_1',
      state: 'published',
    },
    {
      id: 'drv_1_draft',
      tenantId: 'ten_1',
      projectId: 'prj_1',
      pageId: 'dpg_1',
      state: 'draft',
    },
    {
      id: 'drv_2',
      tenantId: 'ten_1',
      projectId: 'prj_1',
      pageId: 'dpg_2',
      state: 'published',
    },
    {
      id: 'drv_other',
      tenantId: 'ten_1',
      projectId: 'prj_other',
      pageId: 'dpg_other_project',
      state: 'published',
    },
  ]

  setProvidersForTest({
    identity: {
      ...providers.identity,
      verifySessionToken: state.verify,
      resolveSessionAccess: state.access,
    },
    entitlements: {
      resolveModules: async () => ['documentation'],
      resolveTeamEntitlements: async () => null,
    },
  })

  state.verify.mockResolvedValue({
    userId: 'user_maintainer',
    organizationId: 'org_1',
    realm: 'enterprise',
  })
  state.access.mockResolvedValue({
    status: 'ok',
    access: {
      userId: 'user_maintainer',
      organizationId: 'org_1',
      permissions: ['docs.maintain'],
      modules: ['documentation'],
    },
  })
  state.people.mockResolvedValue([
    {
      userId: 'user_maintainer',
      membershipId: 'mem_maintainer',
      status: 'active',
      projectsAccess: true,
      permissions: ['docs.maintain'],
      memberType: 'member',
    },
    {
      userId: 'user_viewer',
      membershipId: 'mem_viewer',
      status: 'active',
      projectsAccess: true,
      permissions: ['docs.view'],
      memberType: 'member',
    },
  ])
})

describe('docs archive, restore and delete API', () => {
  it('archives pages in bulk, hides them from reader catalog/nav/detail/search, and restores them', async () => {
    const app = buildApp()

    // Before archiving: both pages appear in catalog and nav.
    const initialCatalog = await request(app)
      .get(`${BASE}/catalog`)
      .set(SERVICE_READER)
    expect(initialCatalog.status).toBe(200)
    expect(
      docsCatalogSchema.parse(initialCatalog.body.data).products[0]?.sets
    ).toEqual([
      {
        key: 'api-reference',
        label: 'API reference',
        pageCount: 2,
        reference: true,
      },
    ])

    // Archive dpg_1 alongside a missing ID and a cross-project ID.
    const archiveRes = await request(app)
      .post(`${BASE}/pages/archive`)
      .set(PERSON_AUTH)
      .send({ pageIds: ['dpg_1', 'dpg_missing', 'dpg_other_project', 'dpg_1'] })
    expect(archiveRes.status).toBe(200)
    expect(archiveRes.body).toEqual({
      data: {
        updated: ['dpg_1'],
        missing: ['dpg_missing', 'dpg_other_project'],
      },
      error: null,
    })

    // Archived metadata stored on dpg_1; foreign page untouched.
    const archivedPage = state.store.pages.find((p) => p.id === 'dpg_1')!
    expect(archivedPage.archivedAt).toBeInstanceOf(Date)
    expect(archivedPage.archivedBy).toBe('user_maintainer')
    expect(
      state.store.pages.find((p) => p.id === 'dpg_other_project')!.archivedAt
    ).toBeNull()

    // Reader catalog now excludes dpg_1 (count drops from 2 to 1).
    const afterArchiveCatalog = await request(app)
      .get(`${BASE}/catalog`)
      .set(SERVICE_READER)
    expect(afterArchiveCatalog.status).toBe(200)
    expect(
      docsCatalogSchema.parse(afterArchiveCatalog.body.data).products[0]?.sets
    ).toEqual([
      {
        key: 'api-reference',
        label: 'API reference',
        pageCount: 1,
        reference: true,
      },
    ])

    // Reader nav, set menu, direct detail, by-key detail and search exclude dpg_1.
    const readerNav = await request(app)
      .get(`${BASE}/pages`)
      .set(SERVICE_READER)
    expect(readerNav.status).toBe(200)
    const navItems = (readerNav.body.data as unknown[]).map((entry) =>
      docsNavPageSchema.parse(entry)
    )
    expect(navItems.map((entry) => entry.id)).toEqual(['dpg_2'])

    const readerMenu = await request(app)
      .get(`${BASE}/catalog/sets/api-reference?product=projects-api`)
      .set(SERVICE_READER)
    expect(readerMenu.status).toBe(200)
    const menuPageIds = docsSetMenuSchema
      .parse(readerMenu.body.data)
      .groups.flatMap((group) => group.items.map((item) => item.pageId))
    expect(menuPageIds).toEqual(['dpg_2'])

    const detailById = await request(app)
      .get(`${BASE}/pages/dpg_1`)
      .set(PERSON_AUTH)
    expect(detailById.status).toBe(404)
    expect(detailById.body.error?.code).toBe('projects/docs-page-not-found')

    const detailByKey = await request(app)
      .get(`${BASE}/pages/by-key?key=api%2Fissues`)
      .set(PERSON_AUTH)
    expect(detailByKey.status).toBe(404)
    expect(detailByKey.body.error?.code).toBe('projects/docs-page-not-found')

    const searchRes = await request(app)
      .get(`${BASE}/search?q=Issues`)
      .set(SERVICE_READER)
    expect(searchRes.status).toBe(200)
    expect(searchRes.body.data.items).toEqual([])

    // Maintainer list endpoints accept includeArchived=true and show archived pages with ISO archivedAt.
    const maintainerNav = await request(app)
      .get(`${BASE}/pages?includeArchived=true`)
      .set(SERVICE_MAINTAINER)
    expect(maintainerNav.status).toBe(200)
    expect(
      docsNavPageSchema
        .array()
        .parse(maintainerNav.body.data)
        .map((p) => ({ id: p.id, archivedAt: p.archivedAt }))
    ).toEqual([
      { id: 'dpg_1', archivedAt: archivedPage.archivedAt!.toISOString() },
      { id: 'dpg_2', archivedAt: null },
    ])

    const maintainerCatalog = await request(app)
      .get(`${BASE}/catalog?includeArchived=true`)
      .set(SERVICE_MAINTAINER)
    expect(maintainerCatalog.status).toBe(200)
    expect(
      docsCatalogSchema.parse(maintainerCatalog.body.data).products[0]?.sets
    ).toEqual([
      {
        key: 'api-reference',
        label: 'API reference',
        pageCount: 2,
        reference: true,
      },
    ])

    const maintainerMenu = await request(app)
      .get(
        `${BASE}/catalog/sets/api-reference?product=projects-api&includeArchived=true`
      )
      .set(SERVICE_MAINTAINER)
    expect(maintainerMenu.status).toBe(200)
    const parsedMaintainerMenu = docsSetMenuSchema.parse(
      maintainerMenu.body.data
    )
    expect(
      parsedMaintainerMenu.groups.flatMap((group) =>
        group.items.map((item) => ({
          pageId: item.pageId,
          archivedAt: item.archivedAt,
        }))
      )
    ).toEqual([
      { pageId: 'dpg_1', archivedAt: archivedPage.archivedAt!.toISOString() },
      { pageId: 'dpg_2', archivedAt: null },
    ])

    // Non-maintainer cannot request includeArchived=true on list endpoints.
    for (const path of [
      `${BASE}/pages?includeArchived=true`,
      `${BASE}/catalog?includeArchived=true`,
      `${BASE}/catalog/sets/api-reference?product=projects-api&includeArchived=true`,
    ]) {
      const forbidden = await request(app).get(path).set(SERVICE_READER)
      expect(forbidden.status).toBe(403)
      expect(forbidden.body.error?.code).toBe(
        'projects/docs-approval-forbidden'
      )
    }

    // Restore dpg_1: catalog, nav and detail show it again.
    const restoreRes = await request(app)
      .post(`${BASE}/pages/restore`)
      .set(PERSON_AUTH)
      .send({ pageIds: ['dpg_1', 'dpg_missing'] })
    expect(restoreRes.status).toBe(200)
    expect(restoreRes.body).toEqual({
      data: { updated: ['dpg_1'], missing: ['dpg_missing'] },
      error: null,
    })
    expect(archivedPage.archivedAt).toBeNull()
    expect(archivedPage.archivedBy).toBeNull()

    const restoredCatalog = await request(app)
      .get(`${BASE}/catalog`)
      .set(SERVICE_READER)
    expect(restoredCatalog.status).toBe(200)
    expect(
      docsCatalogSchema.parse(restoredCatalog.body.data).products[0]?.sets
    ).toEqual([
      {
        key: 'api-reference',
        label: 'API reference',
        pageCount: 2,
        reference: true,
      },
    ])

    const restoredDetail = await request(app)
      .get(`${BASE}/pages/dpg_1`)
      .set(PERSON_AUTH)
    expect(restoredDetail.status).toBe(200)
    expect(restoredDetail.body.data.page.id).toBe('dpg_1')
  })

  it('rejects delete without confirm: true at both HTTP and service layers', async () => {
    const app = buildApp()

    const missingConfirm = await request(app)
      .post(`${BASE}/pages/delete`)
      .set(PERSON_AUTH)
      .send({ pageIds: ['dpg_1'] })
    expect(missingConfirm.status).toBe(400)
    expect(missingConfirm.body.error?.code).toBe('projects/invalid-request')

    const falseConfirm = await request(app)
      .post(`${BASE}/pages/delete`)
      .set(PERSON_AUTH)
      .send({ pageIds: ['dpg_1'], confirm: false })
    expect(falseConfirm.status).toBe(400)
    expect(falseConfirm.body.error?.code).toBe('projects/invalid-request')

    // Direct service call without options also fails closed.
    const serviceMissing = await archiveService.deletePages(
      'org_1',
      'prj_1',
      ['dpg_1'],
      'user_maintainer'
    )
    expect(serviceMissing.data).toBeNull()
    expect(serviceMissing.error?.code).toBe('projects/invalid-request')

    // Neither pages nor revisions were deleted.
    expect(state.store.pages.map((p) => p.id)).toContain('dpg_1')
    expect(
      state.store.revisions.filter((r) => r.pageId === 'dpg_1')
    ).toHaveLength(2)
  })

  it('deletes pages and their revisions in one transaction when confirm: true', async () => {
    const app = buildApp()

    const res = await request(app)
      .post(`${BASE}/pages/delete`)
      .set(PERSON_AUTH)
      .send({
        pageIds: ['dpg_1', 'dpg_missing', 'dpg_other_project'],
        confirm: true,
      })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      data: {
        updated: ['dpg_1'],
        missing: ['dpg_missing', 'dpg_other_project'],
      },
      error: null,
    })

    // Revisions and page deleted via the transaction client (not top-level prisma).
    expect(state.store.txLog).toEqual([
      'tx.start',
      'tx.docsRevision.deleteMany',
      'tx.docsPage.deleteMany',
      'tx.end',
    ])
    expect(state.tx.docsRevision.deleteMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'ten_1',
        projectId: 'prj_1',
        pageId: { in: ['dpg_1'] },
      },
    })
    expect(state.tx.docsPage.deleteMany).toHaveBeenCalledWith({
      where: { tenantId: 'ten_1', projectId: 'prj_1', id: { in: ['dpg_1'] } },
    })
    expect(state.prisma.docsRevision.deleteMany).not.toHaveBeenCalled()
    expect(state.prisma.docsPage.deleteMany).not.toHaveBeenCalled()
    expect(state.store.pages.map((p) => p.id)).toEqual([
      'dpg_2',
      'dpg_other_project',
    ])
    expect(state.store.revisions.map((r) => r.id)).toEqual([
      'drv_2',
      'drv_other',
    ])

    // Deleted page does not appear even with includeArchived=true.
    const maintainerNav = await request(app)
      .get(`${BASE}/pages?includeArchived=true`)
      .set(SERVICE_MAINTAINER)
    expect(maintainerNav.status).toBe(200)
    expect(
      docsNavPageSchema
        .array()
        .parse(maintainerNav.body.data)
        .map((p) => p.id)
    ).toEqual(['dpg_2'])
  })

  it('rolls back revision deletion when page deletion fails inside the transaction', async () => {
    // Structural + mock-rollback check: verifies both deleteMany calls use tx
    // and that revisions are restored if tx.docsPage.deleteMany throws.
    state.tx.docsPage.deleteMany.mockRejectedValueOnce(
      new Error('Simulated DB failure on docsPage.deleteMany')
    )

    await expect(
      archiveRepository.deletePages('ten_1', 'prj_1', ['dpg_1'])
    ).rejects.toThrow('Simulated DB failure on docsPage.deleteMany')

    expect(state.store.txLog).toEqual([
      'tx.start',
      'tx.docsRevision.deleteMany',
      'tx.rollback',
    ])
    expect(state.tx.docsRevision.deleteMany).toHaveBeenCalledOnce()
    expect(state.tx.docsPage.deleteMany).toHaveBeenCalledOnce()
    expect(state.prisma.docsRevision.deleteMany).not.toHaveBeenCalled()
    expect(state.prisma.docsPage.deleteMany).not.toHaveBeenCalled()
    expect(state.store.pages.map((p) => p.id)).toContain('dpg_1')
    expect(
      state.store.revisions.filter((r) => r.pageId === 'dpg_1').map((r) => r.id)
    ).toEqual(['drv_1', 'drv_1_draft'])
  })

  it('scopes archive, restore and delete repository queries by tenantId', async () => {
    state.store.pages.push(
      makePage({
        id: 'dpg_other_tenant',
        tenantId: 'ten_other',
        projectId: 'prj_1',
        key: 'api/other-tenant',
        title: 'Other tenant page',
      })
    )
    state.store.revisions.push({
      id: 'drv_other_tenant',
      tenantId: 'ten_other',
      projectId: 'prj_1',
      pageId: 'dpg_other_tenant',
      state: 'published',
    })

    const archiveRes = await archiveRepository.archivePages(
      'ten_1',
      'prj_1',
      ['dpg_1', 'dpg_other_tenant'],
      'user_maintainer'
    )
    expect(archiveRes).toEqual({
      updated: ['dpg_1'],
      missing: ['dpg_other_tenant'],
    })
    expect(
      state.store.pages.find((p) => p.id === 'dpg_other_tenant')!.archivedAt
    ).toBeNull()
    expect(state.tx.docsPage.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: 'ten_1',
          projectId: 'prj_1',
        }),
      })
    )
    expect(state.tx.docsPage.updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: 'ten_1',
          projectId: 'prj_1',
        }),
      })
    )

    // Pre-archive other-tenant page to confirm restore under ten_1 cannot touch it.
    state.store.pages.find((p) => p.id === 'dpg_other_tenant')!.archivedAt =
      new Date('2026-11-18T18:20:00.000Z')
    const restoreRes = await archiveRepository.restorePages('ten_1', 'prj_1', [
      'dpg_1',
      'dpg_other_tenant',
    ])
    expect(restoreRes).toEqual({
      updated: ['dpg_1'],
      missing: ['dpg_other_tenant'],
    })
    expect(
      state.store.pages.find((p) => p.id === 'dpg_other_tenant')!.archivedAt
    ).toBeInstanceOf(Date)

    const deleteRes = await archiveRepository.deletePages('ten_1', 'prj_1', [
      'dpg_1',
      'dpg_other_tenant',
    ])
    expect(deleteRes).toEqual({
      updated: ['dpg_1'],
      missing: ['dpg_other_tenant'],
    })
    expect(state.store.pages.some((p) => p.id === 'dpg_other_tenant')).toBe(
      true
    )
    expect(state.store.revisions.some((r) => r.id === 'drv_other_tenant')).toBe(
      true
    )
  })

  it('is idempotent when re-archiving archived pages or restoring active pages', async () => {
    const originalArchivedAt = new Date('2026-11-18T12:00:00.000Z')
    const dpg1 = state.store.pages.find((p) => p.id === 'dpg_1')!
    dpg1.archivedAt = originalArchivedAt
    dpg1.archivedBy = 'user_earlier'
    dpg1.updatedAt = 555n

    // Re-archiving only an already-archived page is a no-op (not updated, not missing).
    const noopArchive = await archiveRepository.archivePages(
      'ten_1',
      'prj_1',
      ['dpg_1'],
      'user_maintainer'
    )
    expect(noopArchive).toEqual({ updated: [], missing: [] })
    expect(state.tx.docsPage.updateMany).not.toHaveBeenCalled()
    expect(dpg1.archivedAt).toEqual(originalArchivedAt)
    expect(dpg1.archivedBy).toBe('user_earlier')
    expect(dpg1.updatedAt).toBe(555n)

    // Mixed archive batch updates only the live page and reports only the missing ID.
    const mixedArchive = await archiveRepository.archivePages(
      'ten_1',
      'prj_1',
      ['dpg_1', 'dpg_2', 'dpg_missing'],
      'user_maintainer'
    )
    expect(mixedArchive).toEqual({
      updated: ['dpg_2'],
      missing: ['dpg_missing'],
    })
    expect(dpg1.archivedAt).toEqual(originalArchivedAt)
    expect(dpg1.archivedBy).toBe('user_earlier')
    expect(dpg1.updatedAt).toBe(555n)
    expect(
      state.store.pages.find((p) => p.id === 'dpg_2')!.archivedAt
    ).toBeInstanceOf(Date)

    // Restoring only an already-active page is a no-op (not updated, not missing).
    const dpg2 = state.store.pages.find((p) => p.id === 'dpg_2')!
    dpg2.archivedAt = null
    dpg2.archivedBy = null
    dpg2.updatedAt = 777n
    state.tx.docsPage.updateMany.mockClear()

    const noopRestore = await archiveRepository.restorePages('ten_1', 'prj_1', [
      'dpg_2',
    ])
    expect(noopRestore).toEqual({ updated: [], missing: [] })
    expect(state.tx.docsPage.updateMany).not.toHaveBeenCalled()
    expect(dpg2.updatedAt).toBe(777n)

    // Mixed restore batch restores only the archived page and reports only the missing ID.
    const mixedRestore = await archiveRepository.restorePages(
      'ten_1',
      'prj_1',
      ['dpg_1', 'dpg_2', 'dpg_missing']
    )
    expect(mixedRestore).toEqual({
      updated: ['dpg_1'],
      missing: ['dpg_missing'],
    })
    expect(dpg1.archivedAt).toBeNull()
    expect(dpg1.archivedBy).toBeNull()
    expect(dpg2.updatedAt).toBe(777n)
  })

  it('returns 403 for a verified non-maintainer on archive, restore and delete', async () => {
    const app = buildApp()
    state.verify.mockResolvedValue({
      userId: 'user_viewer',
      organizationId: 'org_1',
      realm: 'enterprise',
    })
    state.access.mockResolvedValue({
      status: 'ok',
      access: {
        userId: 'user_viewer',
        organizationId: 'org_1',
        permissions: ['docs.view'],
        modules: ['documentation'],
      },
    })

    for (const [path, body] of [
      [`${BASE}/pages/archive`, { pageIds: ['dpg_1'] }],
      [`${BASE}/pages/restore`, { pageIds: ['dpg_1'] }],
      [`${BASE}/pages/delete`, { pageIds: ['dpg_1'], confirm: true }],
    ] as const) {
      const res = await request(app)
        .post(path)
        .set({ authorization: 'Bearer viewer-session' })
        .send(body)
      expect(res.status).toBe(403)
      expect(res.body.error?.code).toBe('projects/docs-approval-forbidden')
    }

    expect(state.store.txLog).toEqual([])
    expect(
      state.store.pages.find((p) => p.id === 'dpg_1')!.archivedAt
    ).toBeNull()
  })

  it('returns 403 for a service/agent credential spoofing a maintainer membership', async () => {
    const app = buildApp()

    for (const [path, body] of [
      [`${BASE}/pages/archive`, { pageIds: ['dpg_1'] }],
      [`${BASE}/pages/restore`, { pageIds: ['dpg_1'] }],
      [`${BASE}/pages/delete`, { pageIds: ['dpg_1'], confirm: true }],
    ] as const) {
      const res = await request(app)
        .post(path)
        .set(SERVICE_MAINTAINER)
        .send(body)
      expect(res.status).toBe(403)
      expect(res.body.error?.code).toBe('projects/docs-approval-forbidden')
    }
    expect(state.store.txLog).toEqual([])
  })

  it('returns 503 when the person directory is unavailable', async () => {
    const app = buildApp()
    state.people.mockRejectedValue(new SessionIdentityUnavailable())

    const res = await request(app)
      .post(`${BASE}/pages/archive`)
      .set(PERSON_AUTH)
      .send({ pageIds: ['dpg_1'] })
    expect(res.status).toBe(503)
    expect(res.body.error?.code).toBe('projects/identity-unavailable')
    expect(state.store.txLog).toEqual([])
  })

  it('rejects more than 100 pageIds across HTTP, service and repository layers, and accepts 100', async () => {
    const app = buildApp()
    const tooMany = Array.from({ length: 101 }, (_, i) => `dpg_${i + 1}`)

    for (const [path, body] of [
      [`${BASE}/pages/archive`, { pageIds: tooMany }],
      [`${BASE}/pages/restore`, { pageIds: tooMany }],
      [`${BASE}/pages/delete`, { pageIds: tooMany, confirm: true }],
    ] as const) {
      const res = await request(app).post(path).set(PERSON_AUTH).send(body)
      expect(res.status).toBe(400)
      expect(res.body.error?.code).toBe('projects/invalid-request')
    }

    // Direct service rejection
    const serviceResult = await archiveService.archivePages(
      'org_1',
      'prj_1',
      tooMany,
      'user_maintainer'
    )
    expect(serviceResult.data).toBeNull()
    expect(serviceResult.error?.code).toBe('projects/invalid-request')

    // Direct repository RangeError
    await expect(
      archiveRepository.archivePages(
        'ten_1',
        'prj_1',
        tooMany,
        'user_maintainer'
      )
    ).rejects.toThrow(RangeError)
    await expect(
      archiveRepository.restorePages('ten_1', 'prj_1', tooMany)
    ).rejects.toThrow(RangeError)
    await expect(
      archiveRepository.deletePages('ten_1', 'prj_1', tooMany)
    ).rejects.toThrow(RangeError)

    // Empty array rejected
    const emptyRes = await request(app)
      .post(`${BASE}/pages/archive`)
      .set(PERSON_AUTH)
      .send({ pageIds: [] })
    expect(emptyRes.status).toBe(400)

    // Exactly 100 IDs succeeds
    const exactlyHundred = Array.from({ length: 100 }, (_, i) => `dpg_${i + 1}`)
    const okRes = await request(app)
      .post(`${BASE}/pages/archive`)
      .set(PERSON_AUTH)
      .send({ pageIds: exactlyHundred })
    expect(okRes.status).toBe(200)
    expect(okRes.body.data.updated).toEqual(['dpg_1', 'dpg_2'])
    expect(okRes.body.data.missing).toHaveLength(98)
  })
})

describe('pure catalog archivedAt filtering', () => {
  const entities: CatalogEntity[] = [
    {
      id: 'ent_root',
      key: 'root',
      name: 'Root',
      kind: 'application',
      parentEntityId: null,
      summary: null,
    },
    {
      id: 'ent_api',
      key: 'projects-api',
      name: 'Projects API',
      kind: 'service',
      parentEntityId: 'ent_root',
      summary: null,
    },
  ]
  const activePage: CatalogMenuPage = {
    id: 'dpg_active',
    key: 'api/active',
    title: 'Active',
    summary: null,
    entityId: 'ent_api',
    unitKind: 'endpoint',
    generator: null,
    parentPageId: null,
    navigationOrder: 1,
    archivedAt: null,
    fields: {},
    snapshot: null,
  }
  const archivedPage: CatalogMenuPage = {
    ...activePage,
    id: 'dpg_archived',
    key: 'api/archived',
    title: 'Archived',
    navigationOrder: 2,
    archivedAt: new Date('2026-11-18T18:20:00.000Z'),
  }

  it('excludes archived pages by default and includes them when includeArchived is true', () => {
    const defaultCatalog = buildCatalog({
      project: {
        id: 'prj_1',
        key: 'PROJ',
        name: 'Projects',
        description: null,
      },
      entities,
      pages: [activePage, archivedPage],
    })
    expect(defaultCatalog.products[0]?.sets[0]?.pageCount).toBe(1)

    const withArchivedCatalog = buildCatalog({
      project: {
        id: 'prj_1',
        key: 'PROJ',
        name: 'Projects',
        description: null,
      },
      entities,
      pages: [activePage, archivedPage],
      includeArchived: true,
    })
    expect(withArchivedCatalog.products[0]?.sets[0]?.pageCount).toBe(2)

    const placer = createPlacer(entities)
    expect(
      selectPlacedPages(
        placer,
        [activePage, archivedPage],
        'ent_api',
        'api-reference'
      ).map((p) => p.id)
    ).toEqual(['dpg_active'])
    expect(
      selectPlacedPages(
        placer,
        [activePage, archivedPage],
        'ent_api',
        'api-reference',
        { includeArchived: true }
      ).map((p) => p.id)
    ).toEqual(['dpg_active', 'dpg_archived'])

    const defaultMenu = buildSetMenu({
      entities,
      product: entities[1]!,
      setKey: 'api-reference',
      pages: [activePage, archivedPage],
      categoryGroups: [],
    })
    const defaultMenuItems = defaultMenu.groups.flatMap((g) => g.items)
    expect(defaultMenuItems.map((i) => i.pageId)).toEqual(['dpg_active'])
    expect('archivedAt' in defaultMenuItems[0]!).toBe(false)

    const withArchivedMenu = buildSetMenu({
      entities,
      product: entities[1]!,
      setKey: 'api-reference',
      pages: [activePage, archivedPage],
      categoryGroups: [],
      includeArchived: true,
    })
    expect(
      withArchivedMenu.groups.flatMap((g) =>
        g.items.map((i) => ({
          pageId: i.pageId,
          archivedAt: i.archivedAt,
        }))
      )
    ).toEqual([
      { pageId: 'dpg_active', archivedAt: null },
      { pageId: 'dpg_archived', archivedAt: '2026-11-18T18:20:00.000Z' },
    ])
  })

  it('refuses archive, restore, and delete on private projects for non-members (404) and viewers (403) (Should fix 2)', async () => {
    const app = buildApp()
    const privateBase = '/v1/organizations/org_1/projects/prj_private/docs'

    // Non-member maintainer gets 404 on archive, restore, and delete.
    state.prisma.projectMember.findFirst.mockResolvedValue(null)
    for (const [path, body] of [
      [`${privateBase}/pages/archive`, { pageIds: ['dpg_1'] }],
      [`${privateBase}/pages/restore`, { pageIds: ['dpg_1'] }],
      [`${privateBase}/pages/delete`, { pageIds: ['dpg_1'], confirm: true }],
    ] as const) {
      const res = await request(app).post(path).set(PERSON_AUTH).send(body)
      expect(res.status, path).toBe(404)
      expect(res.body.error?.code).toBe('projects/project-not-found')
    }

    // Viewer member gets 403 on archive, restore, and delete.
    state.prisma.projectMember.findFirst.mockResolvedValue({
      id: 'pm_viewer',
      role: 'viewer',
    })
    for (const [path, body] of [
      [`${privateBase}/pages/archive`, { pageIds: ['dpg_1'] }],
      [`${privateBase}/pages/restore`, { pageIds: ['dpg_1'] }],
      [`${privateBase}/pages/delete`, { pageIds: ['dpg_1'], confirm: true }],
    ] as const) {
      const res = await request(app).post(path).set(PERSON_AUTH).send(body)
      expect(res.status, path).toBe(403)
      expect(res.body.error?.code).toBe('projects/forbidden')
    }
  })
})
