import { beforeEach, describe, expect, it, vi } from 'vitest'

const { findMany } = vi.hoisted(() => ({ findMany: vi.fn() }))

vi.mock('../ai-catalog.transaction-repository.js', () => ({
  db: () => ({ aiModelFamily: { findMany } }),
  withCatalogTransaction: vi.fn(),
}))

import { findModelFamilyAncestors } from '../ai-catalog.repository.js'

beforeEach(() => {
  findMany.mockReset()
})

describe('findModelFamilyAncestors', () => {
  it('loads ancestors in a single query walking parentKey up to 5 levels', async () => {
    findMany.mockResolvedValue([
      { key: 'root', parentKey: null },
      { key: 'l1', parentKey: 'root' },
      { key: 'l2', parentKey: 'l1' },
      { key: 'l3', parentKey: 'l2' },
      { key: 'l4', parentKey: 'l3' },
      { key: 'l5', parentKey: 'l4' },
      { key: 'l6', parentKey: 'l5' },
    ])

    expect(await findModelFamilyAncestors('l6')).toEqual([
      'l5',
      'l4',
      'l3',
      'l2',
      'l1',
    ])
    expect(findMany).toHaveBeenCalledTimes(1)
  })

  it('returns null when the family row is missing and [] for a root family', async () => {
    findMany.mockResolvedValue([
      { key: 'claude', parentKey: null },
      { key: 'claude-opus', parentKey: 'claude' },
    ])

    expect(await findModelFamilyAncestors('missing-family')).toBeNull()
    expect(await findModelFamilyAncestors('claude')).toEqual([])
    expect(await findModelFamilyAncestors('claude-opus')).toEqual(['claude'])
  })

  it('stops cleanly on cycles', async () => {
    findMany.mockResolvedValue([
      { key: 'a', parentKey: 'b' },
      { key: 'b', parentKey: 'a' },
    ])

    expect(await findModelFamilyAncestors('a')).toEqual(['b'])
  })
})
