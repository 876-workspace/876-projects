import { beforeEach, describe, expect, it, vi } from 'vitest'
import { encodeFilterParam, type ViewCondition } from '@876/projects/views'

const db = vi.hoisted(() => ({
  workflowState: { findMany: vi.fn() },
  goal: { findMany: vi.fn() },
  issue: { findMany: vi.fn() },
}))
vi.mock('../../../db/index.js', () => ({ prisma: db }))
vi.mock('../../list-views/index.js', () => ({
  savedViewReader: () => async () => ({
    resourceKey: 'projects.issues',
    definition: {
      filter: {
        logic: 'and',
        conditions: [
          { field: 'priority', operator: 'is-any-of', value: ['high'] },
        ],
      },
    },
  }),
  viewerTimeZone: async () => 'UTC',
}))

import { resolveIssueView } from '../issue-view-query.js'

const resolve = (
  condition: ViewCondition,
  query: Record<string, string> = {},
  scope = {}
) =>
  resolveIssueView({
    organizationId: 'org_1',
    tenantId: 'tenant_1',
    scope,
    query: {
      view: 'system:all',
      filter: encodeFilterParam({ logic: 'and', conditions: [condition] }),
      ...query,
    },
    viewer: {
      userId: 'usr_1',
      permissions: [],
      readableProjectIds: null,
      roleKeys: [],
    },
  })

const named = (field: string, value: string): ViewCondition => ({
  field,
  operator: 'has-any',
  value: [value],
})

describe('resolveIssueView filters', () => {
  beforeEach(() => vi.resetAllMocks())

  it('keeps a saved view’s own conditions only when asked to', async () => {
    const type = named('type', 'wit_1')
    const replaced = await resolve(type, { view: 'saved:lview_1' })
    const kept = await resolve(type, {
      view: 'saved:lview_1',
      keep_view_filter: 'true',
    })

    expect(JSON.stringify(replaced.data?.where)).not.toContain('high')
    expect(JSON.stringify(kept.data?.where)).toContain('high')
    expect(JSON.stringify(kept.data?.where)).toContain('wit_1')
  })

  it('passes record IDs through without reading records', async () => {
    const result = await resolve(named('status', 'wfs_1'))

    expect(JSON.stringify(result.data?.where)).toContain(
      '"workflowStateId":{"in":["wfs_1"]}'
    )
    expect(db.workflowState.findMany).not.toHaveBeenCalled()
  })

  it('suggests the key of a misspelled status and offers no archived one', async () => {
    db.workflowState.findMany.mockResolvedValue([
      { id: 'wfs_1', key: 'in-progress', name: 'In progress' },
      { id: 'wfs_2', key: 'parked', name: 'Parked', archivedAt: 1n },
    ])

    const result = await resolve(named('status', 'in_progress'))

    expect(result.error?.message).toBe(
      'Unknown status "in_progress". Did you mean in-progress? Valid values: in-progress, In progress.'
    )
  })

  it('looks up goals and parents only among what the caller may read', async () => {
    db.goal.findMany.mockResolvedValue([])
    db.issue.findMany.mockResolvedValue([])
    const scope = { readableProjectIds: ['prj_open'], issueIds: ['iss_9'] }

    await resolve(named('goal', 'Secret'), {}, scope)
    const parent = await resolve(named('parent', 'SEC-1'), {}, scope)

    expect(db.goal.findMany.mock.calls[0]![0].where.projectId).toEqual({
      in: ['prj_open'],
    })
    const where = JSON.stringify(db.issue.findMany.mock.calls[0]![0].where)
    expect(where).toContain('prj_open')
    expect(where).not.toContain('iss_9')
    expect(parent.error?.message).toBe('Unknown parent "SEC-1".')
  })
})
