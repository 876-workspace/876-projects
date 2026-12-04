import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  resolveTenant: vi.fn(),
  listBlockReach: vi.fn(),
}))
vi.mock('../tenants/index.js', () => ({ resolveTenant: mocks.resolveTenant }))
vi.mock('./suggestions.repository.js', () => ({
  listBlockReach: mocks.listBlockReach,
}))

import type { BlockReachRow } from './suggestions.repository.js'
import { rankSuggestions, suggestNextIssues } from './suggestions.service.js'

type Root = Partial<Pick<BlockReachRow, 'priority' | 'createdAt' | 'candidate'>>

/** The rows the query returns for one Issue and what it holds up, by depth. */
function reach(
  id: string,
  nodes: Record<string, number>,
  root: Root = {}
): BlockReachRow[] {
  return Object.entries(nodes).map(([nodeId, depth]) => ({
    rootId: id,
    identifier: id,
    title: `Title ${id}`,
    priority: 'none',
    projectKey: 'ALP',
    createdAt: 100,
    candidate: true,
    ...root,
    nodeId,
    nodeIdentifier: nodeId,
    depth,
  }))
}

const order = (rows: BlockReachRow[]) =>
  rankSuggestions(rows, 10).data.map((entry) => entry.issue.identifier)

describe('rankSuggestions', () => {
  it('counts direct and transitive work and names the nearest first', () => {
    const { data } = rankSuggestions(
      reach('A-1', { 'A-10': 1, 'A-4': 3, 'A-2': 1, 'A-3': 2 }),
      5
    )

    expect(data[0]).toEqual({
      issue: {
        id: 'A-1',
        identifier: 'A-1',
        title: 'Title A-1',
        priority: 'none',
        projectKey: 'ALP',
      },
      unblocks: 4,
      chain: ['A-2', 'A-10', 'A-3', 'A-4'],
      reason: 'Unblocks 4 Issues: A-2, A-10, A-3, A-4',
    })
  })

  it('names at most five and says how many more there are', () => {
    const nodes = Object.fromEntries(
      [2, 3, 4, 5, 6, 7, 8].map((n) => [`A-${n}`, n - 1])
    )

    const [first] = rankSuggestions(reach('A-1', nodes), 5).data

    expect(first!.unblocks).toBe(7)
    expect(first!.chain).toEqual(['A-2', 'A-3', 'A-4', 'A-5', 'A-6'])
    expect(first!.reason).toBe(
      'Unblocks 7 Issues: A-2, A-3, A-4, A-5, A-6 and 2 more'
    )
  })

  it('ranks by unblocked work, then priority, then age', () => {
    expect(
      order([
        ...reach('old-low', { x: 1 }, { priority: 'low', createdAt: 1 }),
        ...reach('new-urgent', { x: 1 }, { priority: 'urgent', createdAt: 9 }),
        ...reach('old-urgent', { x: 1 }, { priority: 'urgent', createdAt: 2 }),
        ...reach('none', { x: 1 }, { createdAt: 0 }),
        ...reach('widest', { x: 1, y: 1 }),
      ])
    ).toEqual(['widest', 'old-urgent', 'new-urgent', 'old-low', 'none'])
  })

  it('suggests only ready Issues and honours the limit', () => {
    const rows = [
      ...reach('held', { x: 1, y: 2, z: 3 }, { candidate: false }),
      ...reach('ready', { x: 1 }),
      ...reach('other', { x: 1 }),
    ]

    expect(order(rows)).toEqual(['other', 'ready'])
    expect(rankSuggestions(rows, 1).data).toHaveLength(1)
  })

  it('reports each circular dependency once and counts its Issues once', () => {
    const held = { candidate: false }
    const result = rankSuggestions(
      [
        // R holds up the loop B → C → B, which holds up D.
        ...reach('R', { B: 1, C: 2, D: 2 }),
        ...reach('C', { B: 1, C: 2, D: 2 }, held),
        ...reach('B', { C: 1, D: 1, B: 2 }, held),
        // A second loop that leads into the first is its own group.
        ...reach('E', { F: 1, E: 2, B: 1, C: 2, D: 2 }, held),
        ...reach('F', { E: 1, F: 2, B: 2, C: 3, D: 3 }, held),
        ...reach('S', { S: 1 }, held),
      ],
      5
    )

    expect(result.cycles).toEqual([['B', 'C'], ['E', 'F'], ['S']])
    expect(
      result.data.map((entry) => [entry.issue.id, entry.unblocks])
    ).toEqual([['R', 3]])
  })

  it('returns nothing without dependencies', () => {
    expect(rankSuggestions([], 5)).toEqual({ data: [], cycles: [] })
  })
})

describe('suggestNextIssues', () => {
  const input = {
    scope: { type: 'project' as const, id: 'prj_1' },
    limit: 5,
    access: null,
    membershipId: null,
  }

  beforeEach(() => {
    vi.clearAllMocks()
    mocks.resolveTenant.mockResolvedValue({ id: 'ten_1' })
    mocks.listBlockReach.mockResolvedValue([])
  })

  it('reads the graph of the resolved tenant', async () => {
    const result = await suggestNextIssues('org_1', input)

    expect(result.data).toEqual({
      object: 'projects.next-issue-suggestions',
      data: [],
      cycles: [],
    })
    expect(mocks.listBlockReach).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: 'ten_1', scope: input.scope })
    )
  })

  it('refuses a Project outside the caller’s readable Projects', async () => {
    const result = await suggestNextIssues('org_1', {
      ...input,
      access: {
        projectIds: ['prj_2'],
        allowShared: false,
        teamIds: undefined,
      },
    })

    expect(result.error?.code).toBe('projects/forbidden')
    expect(mocks.listBlockReach).not.toHaveBeenCalled()
  })

  it('reports an unknown organization', async () => {
    mocks.resolveTenant.mockResolvedValue(null)

    const result = await suggestNextIssues('org_x', input)

    expect(result.error?.code).toBe('projects/tenant-not-found')
  })
})
