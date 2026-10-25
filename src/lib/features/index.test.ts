import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  evaluate: vi.fn(),
  getClient: vi.fn(),
  capture: vi.fn(),
  list: vi.fn(),
}))
vi.mock('react', async () => ({
  ...(await vi.importActual<typeof import('react')>('react')),
  cache: <T>(fn: T) => fn,
}))
vi.mock('@sentry/nextjs', () => ({ captureMessage: mocks.capture }))
vi.mock('@/lib/clients/platform', () => ({
  getPlatformClient: mocks.getClient,
}))
import { AGENTS_FLAG, resolveEnabledFeatures } from './index.js'

beforeEach(() => {
  mocks.getClient.mockResolvedValue({
    features: { evaluate: mocks.evaluate, list: mocks.list },
  })
  mocks.evaluate.mockResolvedValue({ data: { data: [] }, error: null })
})

describe('Projects rollout evaluation', () => {
  it('uses the identified organization and app evaluation, never the global catalog', async () => {
    mocks.evaluate.mockResolvedValueOnce({
      data: { data: [{ slug: AGENTS_FLAG }] },
      error: null,
    })
    expect(await resolveEnabledFeatures('usr_1', 'org_1')).toEqual([
      AGENTS_FLAG,
    ])
    expect(mocks.evaluate).toHaveBeenCalledWith({
      appSlug: '876-projects',
      userId: 'usr_1',
      organizationId: 'org_1',
    })
    expect(mocks.list).not.toHaveBeenCalled()
  })
  it('keeps a denied rollout absent even when its global catalog entry exists', async () => {
    mocks.list.mockResolvedValue({
      data: { data: [{ slug: AGENTS_FLAG, enabled: true }] },
      error: null,
    })
    expect(await resolveEnabledFeatures('usr_denied', 'org_1')).toEqual([])
    expect(mocks.list).not.toHaveBeenCalled()
  })
  it('captures expected and configuration outages while failing the flag closed', async () => {
    mocks.evaluate.mockResolvedValueOnce({
      data: null,
      error: { code: 'network/offline' },
    })
    expect(await resolveEnabledFeatures('usr_1', 'org_1')).toEqual([])
    mocks.getClient.mockRejectedValueOnce(
      new Error('configuration unavailable')
    )
    expect(await resolveEnabledFeatures('usr_1', 'org_1')).toEqual([])
    expect(mocks.capture).toHaveBeenCalledTimes(2)
  })
})
