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
