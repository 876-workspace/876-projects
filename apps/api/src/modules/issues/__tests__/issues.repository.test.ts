import { describe, expect, it } from 'vitest'
import { buildWhereClause } from '../issues.repository.js'

describe('Issue Team visibility query scope', () => {
  it('filters by readable Teams in the database predicate before pagination', () => {
    expect(
      buildWhereClause('tenant1', {
        readableTeamIds: ['team-a', 'team-b'],
      })
    ).toMatchObject({
      tenantId: 'tenant1',
      AND: [{ teamId: { in: ['team-a', 'team-b'] } }],
    })
  })

  it('returns no Team-owned Issues when the principal can read no Teams', () => {
    expect(buildWhereClause('tenant1', { readableTeamIds: [] })).toMatchObject({
      tenantId: 'tenant1',
      AND: [{ teamId: { in: [] } }],
    })
  })
})

describe('Issue search query', () => {
  const searchTermWhere = (term: string) => ({
    OR: [
      { title: { contains: term, mode: 'insensitive' } },
      { identifier: { contains: term, mode: 'insensitive' } },
      { description: { contains: term, mode: 'insensitive' } },
    ],
  })

  // Regression: PROJ-1489, Issue search treated several words as one exact phrase.
  it('matches two words independently across the searched fields', () => {
    const where = buildWhereClause('tenant1', { q: 'complete Run' })

    expect(where.AND).toEqual([
      searchTermWhere('complete'),
      searchTermWhere('Run'),
    ])
  })

  it('requires a word that is nowhere in the Issue', () => {
    const where = buildWhereClause('tenant1', { q: 'complete nowhere' })

    expect(where.AND).toEqual([
      searchTermWhere('complete'),
      searchTermWhere('nowhere'),
    ])
  })

  it('keeps a quoted phrase in its given order', () => {
    const where = buildWhereClause('tenant1', { q: '"Run complete"' })

    expect(where.AND).toEqual([searchTermWhere('Run complete')])
  })

  it('uses at most eight search terms', () => {
    const words = Array.from({ length: 9 }, (_, index) => `word-${index + 1}`)
    const where = buildWhereClause('tenant1', { q: words.join(' ') })

    expect(where.AND).toEqual(words.slice(0, 8).map(searchTermWhere))
  })
})
