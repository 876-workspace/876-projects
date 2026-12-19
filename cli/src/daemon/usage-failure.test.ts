import { beforeEach, expect, it, vi } from 'vitest'
import { learnRexQuotaFailure } from './usage-failure.js'

const mocks = vi.hoisted(() => ({
  retrieve: vi.fn(),
  record: vi.fn(),
  recordRoute: vi.fn(),
}))
vi.mock('./delegations.js', () => ({
  resolveDelegationApi: async () => ({
    organizationId: 'org',
    projects: { delivery: { fleet: { retrieve: mocks.retrieve } } },
  }),
}))
vi.mock('./usage-preflight.js', () => ({
  createUsageDependencies: () => ({
    ledger: { record: mocks.record, recordRoute: mocks.recordRoute },
  }),
}))
beforeEach(() => {
  vi.clearAllMocks()
  mocks.retrieve.mockResolvedValue({
    data: {
      machines: [
        {
          id: 'm1',
          agents: [
            {
              executionId: 'agex_1',
              harness: 'agy',
              model: 'gemini',
              accountRef: 'agy3',
            },
          ],
        },
      ],
    },
  })
})

it('learns an exhausted account from the terminal error and preserves the reset', async () => {
  await learnRexQuotaFailure(
    'agex_1',
    'm1',
    {
      exit_code: 3,
      error:
        'RESOURCE_EXHAUSTED (code 429): Individual quota reached. Resets in 2h',
    },
    1000
  )
  expect(mocks.recordRoute).toHaveBeenCalledWith(
    expect.objectContaining({
      accountRef: 'agy3',
      reason: 'quota',
      resetAt: 8200,
      observedByExecutionId: 'agex_1',
    })
  )
  expect(mocks.record).toHaveBeenCalledWith([
    expect.objectContaining({
      accountRef: 'agy3',
      state: 'exhausted',
      provenance: 'error',
      resetsAt: 8200,
    }),
  ])
})

it('does not learn quota from a normal exit', async () => {
  await learnRexQuotaFailure('agex_1', 'm1', { exit_code: 0 }, 1000)
  expect(mocks.retrieve).not.toHaveBeenCalled()
  expect(mocks.recordRoute).not.toHaveBeenCalled()
})
