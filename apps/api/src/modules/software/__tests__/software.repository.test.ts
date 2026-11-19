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
} from '../software.repository.js'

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
