import { describe, expect, it, vi } from 'vitest'

const { findMany } = vi.hoisted(() => ({ findMany: vi.fn() }))
vi.mock('../ai-catalog.transaction-repository.js', () => ({
  db: () => ({ aiModel: { findMany } }),
  withCatalogTransaction: vi.fn(),
}))

import { listModelsFiltered } from '../ai-catalog.repository.js'

describe('model family filter', () => {
  it('includes models in a direct child family', async () => {
    const child = {
      key: 'child-model',
      familyKey: 'child',
      familyRecord: { name: 'Child', parentKey: 'parent' },
    }
    findMany.mockImplementation(async ({ where }) => {
      const clauses = where.AND[0].OR
      return [child].filter((model) =>
        clauses.some(
          (clause: {
            familyKey?: string
            familyRecord?: { parentKey: string }
          }) =>
            clause.familyKey === model.familyKey ||
            clause.familyRecord?.parentKey === model.familyRecord.parentKey
        )
      )
    })
    expect(await listModelsFiltered({ family: 'parent' })).toEqual([child])
  })
})
