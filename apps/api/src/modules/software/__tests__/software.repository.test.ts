import { beforeEach, describe, expect, it, vi } from 'vitest'

type StoredPage = {
  id: string
  tenantId: string
  projectId: string
  entityId: string | null
  unitKind: string | null
  unitStatus: string | null
  archivedAt: Date | null
  sections: Array<{ key: string; bodyMarkdown: string | null }>
}

const state = vi.hoisted(() => {
  const pages: StoredPage[] = []
  const findMany = vi.fn(
    async (args?: {
      where?: {
        tenantId?: string
        unitKind?: string
        entityId?: { in?: string[] }
        archivedAt?: Date | null
      }
    }) => {
      const where = args?.where
      return pages.filter((row) => {
        if (!where) return true
        if (where.tenantId !== undefined && row.tenantId !== where.tenantId)
          return false
        if (where.unitKind !== undefined && row.unitKind !== where.unitKind)
          return false
        if (
          where.entityId?.in &&
          (row.entityId === null || !where.entityId.in.includes(row.entityId))
        )
          return false
        if ('archivedAt' in where && where.archivedAt === null) {
          if (row.archivedAt !== null) return false
        }
        return true
      })
    }
  )
  return { pages, findMany }
})

vi.mock('../../../db/index.js', () => ({
  get prisma() {
    return { docsPage: { findMany: state.findMany } }
  },
}))
vi.mock('../../docs/index.js', () => ({
  parseFieldsMarkdown: vi.fn((markdown: string | null) => {
    if (!markdown) return {}
    const match = markdown.match(/```json\n([\s\S]*?)\n```/)
    return match ? (JSON.parse(match[1]!) as Record<string, unknown>) : {}
  }),
}))

import {
  SYSTEM_MAP_ENTITY_LIMIT,
  listSystemMapUnitPages,
  setDocDepth,
} from '../software.repository.js'
import type { Prisma } from '../../../db/generated/prisma/client.js'

beforeEach(() => {
  vi.clearAllMocks()
  state.pages.length = 0
})

describe('software repository system map unit pages', () => {
  it('excludes archived docs pages when listing overview and workflow unit pages', async () => {
    state.pages.push(
      {
        id: 'dpg_live_overview',
        tenantId: 'ten_1',
        projectId: 'prj_a',
        entityId: 'ent_1',
        unitKind: 'overview',
        unitStatus: 'verified',
        archivedAt: null,
        sections: [
          {
            key: 'fields',
            bodyMarkdown: '```json\n{"purpose":"Tracks orders."}\n```',
          },
        ],
      },
      {
        id: 'dpg_archived_overview',
        tenantId: 'ten_1',
        projectId: 'prj_a',
        entityId: 'ent_2',
        unitKind: 'overview',
        unitStatus: 'verified',
        archivedAt: new Date('2026-11-18T18:20:00.000Z'),
        sections: [
          {
            key: 'fields',
            bodyMarkdown: '```json\n{"purpose":"Archived purpose."}\n```',
          },
        ],
      },
      {
        id: 'dpg_archived_workflow',
        tenantId: 'ten_1',
        projectId: 'prj_a',
        entityId: 'wf_1',
        unitKind: 'workflow',
        unitStatus: 'verified',
        archivedAt: new Date('2026-11-18T18:20:00.000Z'),
        sections: [
          {
            key: 'fields',
            bodyMarkdown:
              '```json\n{"participants":[{"entityKey":"app-a"}]}\n```',
          },
        ],
      }
    )

    const overviews = await listSystemMapUnitPages('ten_1', 'overview', [
      'ent_1',
      'ent_2',
    ])
    expect(overviews).toEqual([
      {
        entityId: 'ent_1',
        projectId: 'prj_a',
        unitStatus: 'verified',
        fields: { purpose: 'Tracks orders.' },
      },
    ])
    expect(state.findMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'ten_1',
        unitKind: 'overview',
        entityId: { in: ['ent_1', 'ent_2'] },
        archivedAt: null,
      },
      select: {
        entityId: true,
        projectId: true,
        unitStatus: true,
        sections: { where: { key: 'fields' }, select: { bodyMarkdown: true } },
      },
      orderBy: { id: 'asc' },
      take: SYSTEM_MAP_ENTITY_LIMIT,
    })

    const workflows = await listSystemMapUnitPages('ten_1', 'workflow', [
      'wf_1',
    ])
    expect(workflows).toEqual([])
    expect(state.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: 'ten_1',
          unitKind: 'workflow',
          entityId: { in: ['wf_1'] },
          archivedAt: null,
        }),
      })
    )
  })
})

describe('software repository setDocDepth', () => {
  type EntityRecord = {
    id: string
    tenantId: string
    projectId: string
    docDepth: 'stub' | 'outline' | 'documented'
    docPageId: string | null
    reviewState: 'proposed' | 'accepted'
    revision: number
    archivedAt: bigint | null
    updatedAt: bigint
  }

  function makeTx(initial: EntityRecord | null) {
    let stored = initial ? { ...initial } : null
    const findFirst = vi.fn(
      async ({
        where,
      }: {
        where: {
          id: string
          tenantId: string
          projectId: string
          archivedAt: null
        }
      }) => {
        if (
          !stored ||
          stored.id !== where.id ||
          stored.tenantId !== where.tenantId ||
          stored.projectId !== where.projectId ||
          stored.archivedAt !== null
        ) {
          return null
        }
        return { ...stored }
      }
    )
    const update = vi.fn(
      async ({
        where,
        data,
      }: {
        where: { id: string }
        data: {
          docDepth?: 'stub' | 'outline' | 'documented'
          docPageId?: string | null
          revision?: { increment: number }
          updatedAt?: bigint
        }
      }) => {
        if (!stored || stored.id !== where.id)
          throw new Error(`Unexpected update for ${where.id}`)
        stored = {
          ...stored,
          ...(data.docDepth !== undefined ? { docDepth: data.docDepth } : {}),
          ...(data.docPageId !== undefined ? { docPageId: data.docPageId } : {}),
          revision: stored.revision + (data.revision?.increment ?? 0),
          ...(data.updatedAt !== undefined ? { updatedAt: data.updatedAt } : {}),
        }
        return { ...stored }
      }
    )
    return {
      tx: { softwareEntity: { findFirst, update } } as unknown as Prisma.TransactionClient,
      findFirst,
      update,
      current: () => stored,
    }
  }

  it('raises stub to documented and binds docPageId when none is set without changing reviewState', async () => {
    const { tx, update, current } = makeTx({
      id: 'ent_1',
      tenantId: 'ten_1',
      projectId: 'prj_a',
      docDepth: 'stub',
      docPageId: null,
      reviewState: 'proposed',
      revision: 1,
      archivedAt: null,
      updatedAt: 100n,
    })

    const result = await setDocDepth(
      'ten_1',
      'prj_a',
      'ent_1',
      'documented',
      'dpg_1',
      tx
    )

    expect(result).toMatchObject({
      id: 'ent_1',
      docDepth: 'documented',
      docPageId: 'dpg_1',
      reviewState: 'proposed',
      revision: 2,
    })
    expect(current()?.docDepth).toBe('documented')
    expect(update).toHaveBeenCalledTimes(1)
    expect(update.mock.calls[0]?.[0].data).not.toHaveProperty('reviewState')
  })

  it('does not overwrite an existing docPageId when raising depth', async () => {
    const { tx, update } = makeTx({
      id: 'ent_1',
      tenantId: 'ten_1',
      projectId: 'prj_a',
      docDepth: 'stub',
      docPageId: 'dpg_existing',
      reviewState: 'accepted',
      revision: 2,
      archivedAt: null,
      updatedAt: 100n,
    })

    const result = await setDocDepth(
      'ten_1',
      'prj_a',
      'ent_1',
      'documented',
      'dpg_other',
      tx
    )

    expect(result).toMatchObject({
      docDepth: 'documented',
      docPageId: 'dpg_existing',
      revision: 3,
    })
    expect(update).toHaveBeenCalledTimes(1)
    expect(update.mock.calls[0]?.[0].data).not.toHaveProperty('docPageId')
  })

  it('leaves an already documented entity with a docPageId untouched and never downgrades', async () => {
    const { tx, update } = makeTx({
      id: 'ent_1',
      tenantId: 'ten_1',
      projectId: 'prj_a',
      docDepth: 'documented',
      docPageId: 'dpg_existing',
      reviewState: 'accepted',
      revision: 5,
      archivedAt: null,
      updatedAt: 100n,
    })

    const same = await setDocDepth(
      'ten_1',
      'prj_a',
      'ent_1',
      'documented',
      'dpg_other',
      tx
    )
    expect(same).toMatchObject({
      docDepth: 'documented',
      docPageId: 'dpg_existing',
      revision: 5,
    })

    const downgrade = await setDocDepth(
      'ten_1',
      'prj_a',
      'ent_1',
      'outline',
      'dpg_other',
      tx
    )
    expect(downgrade).toMatchObject({
      docDepth: 'documented',
      docPageId: 'dpg_existing',
      revision: 5,
    })
    expect(update).not.toHaveBeenCalled()
  })

  it('returns null without updating when the entity is missing or archived', async () => {
    const missing = makeTx(null)
    expect(
      await setDocDepth('ten_1', 'prj_a', 'ent_missing', 'documented', 'dpg_1', missing.tx)
    ).toBeNull()
    expect(missing.update).not.toHaveBeenCalled()

    const archived = makeTx({
      id: 'ent_archived',
      tenantId: 'ten_1',
      projectId: 'prj_a',
      docDepth: 'stub',
      docPageId: null,
      reviewState: 'accepted',
      revision: 1,
      archivedAt: 1700000000n,
      updatedAt: 100n,
    })
    expect(
      await setDocDepth('ten_1', 'prj_a', 'ent_archived', 'documented', 'dpg_1', archived.tx)
    ).toBeNull()
    expect(archived.update).not.toHaveBeenCalled()
  })
})
