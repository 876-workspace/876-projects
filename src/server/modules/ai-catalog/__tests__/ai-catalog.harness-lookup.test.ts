import { beforeEach, expect, it, vi } from 'vitest'

const { findUnique } = vi.hoisted(() => ({ findUnique: vi.fn() }))
vi.mock('../ai-catalog.transaction-repository.js', () => ({
  db: () => ({ aiHarness: { findUnique } }),
  withCatalogTransaction: vi.fn(),
}))

import { findHarness } from '../ai-catalog.repository.js'

beforeEach(() => findUnique.mockReset())

it.each([
  ['muse', 'muse-code'],
  ['codex', 'codex-cli'],
  ['claude', 'claude-code'],
  ['gemini', 'gemini-cli'],
  ['open-code', 'opencode'],
  [' Muse Code ', 'muse-code'],
])('resolves %s to the canonical registry row %s', async (alias, key) => {
  const row = { id: `harness:${key}`, key }
  findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(row)
  expect(await findHarness(alias)).toEqual(row)
  expect(findUnique.mock.calls).toEqual([
    [{ where: { key: alias } }],
    [{ where: { key } }],
  ])
})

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
