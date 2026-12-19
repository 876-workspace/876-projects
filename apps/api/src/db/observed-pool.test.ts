import { beforeEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ warn: vi.fn(), connect: vi.fn() }))
vi.mock('../platform/logger.js', () => ({
  getLogger: () => ({ warn: mocks.warn }),
}))

// Use a prototype implementation, matching the real pg Pool overloads.
vi.mock('pg', () => ({
  Pool: class {
    connect(...args: unknown[]) {
      return mocks.connect(...args)
    }
  },
}))
const { ObservedPool } = await import('./observed-pool.js')

beforeEach(() => {
  vi.clearAllMocks()
  vi.restoreAllMocks()
})

it('logs a single structured acquire warning on the promise path', async () => {
  const clock = vi
    .spyOn(Date, 'now')
    .mockReturnValueOnce(100)
    .mockReturnValueOnce(1200)
  const client = {}
  mocks.connect.mockResolvedValue(client)
  expect(await new ObservedPool().connect()).toBe(client)
  expect(mocks.warn).toHaveBeenCalledExactlyOnceWith(
    { waitMs: 1100 },
    'database_acquire_slow'
  )
  clock.mockRestore()
})
