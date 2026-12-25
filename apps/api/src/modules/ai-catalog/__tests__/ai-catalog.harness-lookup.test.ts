import { beforeEach, expect, it, vi } from 'vitest'

const { findUnique } = vi.hoisted(() => ({ findUnique: vi.fn() }))
vi.mock('../ai-catalog.transaction-repository.js', () => ({
  db: () => ({ aiHarness: { findUnique } }),
  withCatalogTransaction: vi.fn(),
}))

import { findHarness } from '../ai-catalog.repository.js'

beforeEach(() => findUnique.mockReset())

it('preserves an exact registry key over an alias', async () => {
  const row = { id: 'custom:muse', key: 'muse' }
  findUnique.mockResolvedValueOnce(row)
  expect(await findHarness('muse')).toEqual(row)
  expect(findUnique).toHaveBeenCalledTimes(1)
})

it('does not guess an unknown harness', async () => {
  findUnique.mockResolvedValue(null)
  expect(await findHarness('unknown-harness')).toBeNull()
  expect(findUnique).toHaveBeenCalledTimes(1)
})
