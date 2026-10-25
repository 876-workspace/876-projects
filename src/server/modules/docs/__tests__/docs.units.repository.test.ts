import { beforeEach, expect, it, vi } from 'vitest'
const tx = vi.hoisted(() => ({
  docsProjectConfig: {
    upsert: vi.fn(),
    updateMany: vi.fn(),
    findFirst: vi.fn(),
  },
  docsPage: { findMany: vi.fn() },
}))
vi.mock('../../../db/index.js', () => ({
  prisma: { $transaction: async (fn: (tx: unknown) => unknown) => fn(tx) },
}))
import { checkState } from '../docs.units.repository.js'
const profile = {
  containers: [],
  classifiedAt: '2026-10-24T00:00:00Z',
  detectorVersion: 'first',
}
beforeEach(() => {
  vi.clearAllMocks()
  tx.docsPage.findMany.mockResolvedValue([])
})
it('stores the first profile only and leaves repo writes disabled by default', async () => {
  let stored: unknown = null
  tx.docsProjectConfig.upsert.mockImplementation(async ({ create }) => {
    stored ??= create.profile
  })
  tx.docsProjectConfig.updateMany.mockImplementation(async ({ data }) => {
    stored ??= data.profile
  })
  tx.docsProjectConfig.findFirst.mockImplementation(async () => ({
    profile: stored,
    repoWrites: false,
  }))
  await checkState('t', 'p', { paths: [], profile })
  const state = await checkState('t', 'p', {
    paths: [],
    profile: { ...profile, detectorVersion: 'second' },
  })
  expect(state.profile).toEqual(profile)
  expect(state.repoWrites).toBe(false)
  expect(
    tx.docsProjectConfig.upsert.mock.calls.every(
      ([input]) => Object.keys(input.update).length === 0
    )
  ).toBe(true)
  expect(
    tx.docsProjectConfig.updateMany.mock.calls[0]?.[0].where.profile
  ).toHaveProperty('equals')
})
it('does not create a configuration on a read without profile', async () => {
  tx.docsProjectConfig.findFirst.mockResolvedValue(null)
  expect(await checkState('t', 'p', { paths: [] })).toEqual({
    profile: null,
    repoWrites: false,
    pages: [],
  })
  expect(tx.docsProjectConfig.upsert).not.toHaveBeenCalled()
  expect(tx.docsPage.findMany.mock.calls[0]?.[0].select).toEqual({
    unitKey: true,
    unitKind: true,
    title: true,
    unitStatus: true,
    sourceAnchors: true,
  })
})
