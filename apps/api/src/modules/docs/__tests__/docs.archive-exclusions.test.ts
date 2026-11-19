import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { providers, setProvidersForTest } from '../../../providers/index.js'

type StoredPage = {
  id: string
  tenantId: string
  projectId: string
  key: string
  title: string
  entityId: string | null
  lifecycle: string
  archivedAt: Date | null
  unitKind: string | null
  unitKey: string | null
  unitStatus: string | null
  sourceReferences: string[]
  navigationOrder: number | null
  updatedAt: bigint
  sections: Array<{ key: string; bodyMarkdown: string | null }>
  links: Array<{
    tenantId: string
    projectId: string
    targetType: string
    relation: string
    targetId: string
  }>
}

const state = vi.hoisted(() => {
  const store = {
    pages: [] as StoredPage[],
  }

  function matchesWhere(
    row: Record<string, unknown>,
    where: Record<string, unknown> | undefined
  ): boolean {
    if (!where) return true
    for (const [key, condition] of Object.entries(where)) {
      if (condition === undefined) continue
      if (key === 'OR' && Array.isArray(condition)) {
        if (
          !condition.some((entry) =>
            matchesWhere(row, entry as Record<string, unknown>)
          )
        )
          return false
        continue
      }
      if (key === 'links' && condition && typeof condition === 'object') {
        const some = (condition as { some?: Record<string, unknown> }).some
        const links = (row.links as Record<string, unknown>[]) ?? []
        if (some && !links.some((link) => matchesWhere(link, some)))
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
        return false
      }
      if (value !== condition) return false
    }
    return true
  }

  const prisma = {
    docsPage: {
      count: vi.fn(async (args?: { where?: Record<string, unknown> }) =>
        store.pages.filter((page) => matchesWhere(page, args?.where)).length
      ),
      findMany: vi.fn(async (args?: { where?: Record<string, unknown> }) =>
        store.pages.filter((page) => matchesWhere(page, args?.where))
      ),
      findFirst: vi.fn(async (args?: { where?: Record<string, unknown> }) =>
        store.pages.find((page) => matchesWhere(page, args?.where)) ?? null
      ),
    },
    docsTeamspace: {
      findFirst: vi.fn(async () => ({
        id: 'dts_1',
        tenantId: 'ten_1',
        status: 'active',
      })),
    },
    docsPageTeamspace: {
      upsert: vi.fn(async () => ({})),
    },
    $queryRaw: vi.fn<(query?: unknown) => Promise<unknown[]>>(async () => []),
  }

  return {
    store,
    prisma,
    flags: vi.fn(async () => new Set(['projects_teamspaces'])),
    people: vi.fn(),
    verify: vi.fn(),
    access: vi.fn(),
  }
})

vi.mock('../../../db/index.js', () => ({ prisma: state.prisma }))
vi.mock('../../../platform/team-identity.js', () => ({
  resolveTeamFlags: state.flags,
  loadCoreTeamPeople: state.people,
}))
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async () => ({ id: 'ten_1' })),
}))

import { errorHandler } from '../../../http/error-handler.js'
import {
  countUnboundPages,
  listCoveredPages,
  listPagesByEntityIds,
} from '../docs.context.repository.js'
import { listActiveUnits } from '../docs.progress.js'
import { countUnitReadiness } from '../docs.readiness.repository.js'
import { listUnitPagesWithFields } from '../docs.undecided.repository.js'
import { createDocsTeamspacesRouter } from '../docs.teamspaces.routes.js'

function makePage(overrides: Partial<StoredPage> = {}): StoredPage {
  return {
    id: 'dpg_live',
    tenantId: 'ten_1',
    projectId: 'prj_1',
    key: 'guides/live',
    title: 'Live page',
    entityId: null,
    lifecycle: 'active',
    archivedAt: null,
    unitKind: 'endpoint',
    unitKey: 'endpoint:apps/api/live',
    unitStatus: 'verified',
    sourceReferences: [],
    navigationOrder: 1,
    updatedAt: 100n,
    sections: [],
    links: [],
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  state.store.pages = []
  setProvidersForTest({
    identity: {
      ...providers.identity,
      verifySessionToken: state.verify,
      resolveSessionAccess: state.access,
    },
    entitlements: {
      resolveModules: async () => ['projects', 'documentation'],
      resolveTeamEntitlements: async () => null,
    },
  })
  state.verify.mockResolvedValue({
    userId: 'usr_maintainer',
    organizationId: 'org_1',
    realm: 'enterprise',
  })
  state.access.mockResolvedValue({
    status: 'ok',
    access: {
      userId: 'usr_maintainer',
      organizationId: 'org_1',
      permissions: ['projects.view', 'docs.maintain'],
      modules: ['projects', 'documentation'],
    },
  })
  state.people.mockResolvedValue([
    {
      userId: 'usr_maintainer',
      membershipId: 'mem_maintainer',
      status: 'active',
      projectsAccess: true,
      permissions: ['projects.view', 'docs.maintain'],
      memberType: 'member',
    },
  ])
})

describe('F01 archivedAt exclusion across reader-adjacent and progress queries', () => {
  it('countUnboundPages excludes archived pages', async () => {
    state.store.pages = [
      makePage({ id: 'dpg_live', entityId: null, archivedAt: null }),
      makePage({
        id: 'dpg_archived',
        entityId: null,
        archivedAt: new Date('2026-11-18T18:20:00.000Z'),
      }),
    ]
    const count = await countUnboundPages('ten_1', 'prj_1')
    expect(count).toBe(1)
    expect(state.prisma.docsPage.count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ archivedAt: null }),
      })
    )
  })

  it('listCoveredPages excludes archived pages', async () => {
    const coverLink = {
      tenantId: 'ten_1',
      projectId: 'prj_1',
      targetType: 'software-entity',
      relation: 'covers',
      targetId: 'ent_1',
    }
    state.store.pages = [
      makePage({
        id: 'dpg_live',
        entityId: null,
        archivedAt: null,
        links: [coverLink],
      }),
      makePage({
        id: 'dpg_archived',
        entityId: null,
        archivedAt: new Date('2026-11-18T18:20:00.000Z'),
        links: [coverLink],
      }),
    ]
    const rows = await listCoveredPages('ten_1', 'prj_1', ['ent_1'])
    expect(rows.map((row) => row.id)).toEqual(['dpg_live'])
    expect(state.prisma.docsPage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ archivedAt: null }),
      })
    )
  })

  it('listPagesByEntityIds excludes archived pages', async () => {
    state.store.pages = [
      makePage({ id: 'dpg_live', entityId: 'ent_1', archivedAt: null }),
      makePage({
        id: 'dpg_archived',
        entityId: 'ent_1',
        archivedAt: new Date('2026-11-18T18:20:00.000Z'),
      }),
    ]
    const rows = await listPagesByEntityIds('ten_1', 'prj_1', ['ent_1'])
    expect(rows.map((row) => row.id)).toEqual(['dpg_live'])
    expect(state.prisma.docsPage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ archivedAt: null }),
      })
    )
  })

  it('listActiveUnits excludes archived pages from progress rows and total', async () => {
    state.store.pages = [
      makePage({ id: 'dpg_live', unitKind: 'endpoint', archivedAt: null }),
      makePage({
        id: 'dpg_archived',
        unitKind: 'endpoint',
        archivedAt: new Date('2026-11-18T18:20:00.000Z'),
      }),
    ]
    const result = await listActiveUnits(
      'ten_1',
      'prj_1',
      [{ unitStatus: 'verified' }],
      20
    )
    expect(result.rows.map((row) => row.id)).toEqual(['dpg_live'])
    expect(result.total).toBe(1)
    expect(state.prisma.docsPage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ archivedAt: null }),
      })
    )
    expect(state.prisma.docsPage.count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ archivedAt: null }),
      })
    )
  })

  it('countUnitReadiness excludes archived pages in raw SQL', async () => {
    await countUnitReadiness('ten_1', ['prj_1'])
    expect(state.prisma.$queryRaw).toHaveBeenCalledOnce()
    const sqlArg = state.prisma.$queryRaw.mock.calls[0]?.[0] as
      | { strings?: readonly string[]; sql?: string }
      | undefined
    const queryText = sqlArg?.sql ?? sqlArg?.strings?.join('?') ?? ''
    expect(queryText).toContain("p.lifecycle = 'active'")
    expect(queryText).toContain('p.archived_at IS NULL')
  })

  it('listUnitPagesWithFields excludes archived pages', async () => {
    state.store.pages = [
      makePage({
        id: 'dpg_live',
        unitKind: 'business-rule',
        unitKey: 'rule:live',
        archivedAt: null,
      }),
      makePage({
        id: 'dpg_archived',
        unitKind: 'business-rule',
        unitKey: 'rule:archived',
        archivedAt: new Date('2026-11-18T18:20:00.000Z'),
      }),
    ]
    const rows = await listUnitPagesWithFields('ten_1', 'prj_1')
    expect(rows.map((row) => row.id)).toEqual(['dpg_live'])
    expect(state.prisma.docsPage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ archivedAt: null }),
      })
    )
  })

  it('POST /:teamspaceId/pages refuses adding an archived page to a teamspace', async () => {
    state.store.pages = [
      makePage({ id: 'dpg_live', archivedAt: null }),
      makePage({
        id: 'dpg_archived',
        archivedAt: new Date('2026-11-18T18:20:00.000Z'),
      }),
    ]
    const app = express()
    app.use(express.json())
    app.use(
      '/v1/organizations/:organizationId/docs/teamspaces',
      createDocsTeamspacesRouter()
    )
    app.use(errorHandler)

    const archivedRes = await request(app)
      .post('/v1/organizations/org_1/docs/teamspaces/dts_1/pages')
      .set({ authorization: 'Bearer maintainer-session' })
      .send({ pageId: 'dpg_archived' })
    expect(archivedRes.status).toBe(404)
    expect(archivedRes.body.error?.code).toBe('projects/docs-page-not-found')
    expect(state.prisma.docsPageTeamspace.upsert).not.toHaveBeenCalled()

    const liveRes = await request(app)
      .post('/v1/organizations/org_1/docs/teamspaces/dts_1/pages')
      .set({ authorization: 'Bearer maintainer-session' })
      .send({ pageId: 'dpg_live' })
    expect(liveRes.status).toBe(201)
    expect(state.prisma.docsPageTeamspace.upsert).toHaveBeenCalledOnce()
  })
})
