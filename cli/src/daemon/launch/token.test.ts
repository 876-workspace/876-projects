import { describe, expect, it, vi } from 'vitest'

import type { LaunchProjectsClient } from '../../projects.js'
import { delegationTtlSeconds, issueLaunchToken } from './token.js'

const launchWith = (issue: ReturnType<typeof vi.fn>) =>
  ({
    issueDelegationToken: issue,
    refreshDelegationToken: vi.fn(),
  }) as unknown as LaunchProjectsClient

describe('delegationTtlSeconds', () => {
  it('defaults to two hours and clamps the maximum runtime to a minute..a day', () => {
    expect(delegationTtlSeconds(undefined)).toBe(7200)
    expect(delegationTtlSeconds(1000)).toBe(60)
    expect(delegationTtlSeconds(600_000)).toBe(600)
    expect(delegationTtlSeconds(10 ** 9)).toBe(86400)
  })
})

describe('issueLaunchToken', () => {
  it('issues with the TTL, parent and capabilities', async () => {
    const issue = vi.fn(async () => ({
      data: { id: 'tok', token: 's', expiresAt: 1 },
      error: null,
    }))
    const result = await issueLaunchToken({
      launch: launchWith(issue),
      executionId: 'exec',
      parentExecutionId: null,
      maxRuntimeMs: 120_000,
      grants: ['execution.report'],
      capabilities: ['execution.report'],
      warnings: [],
    })
    expect(result).toMatchObject({ ok: true, token: { id: 'tok' } })
    expect(issue).toHaveBeenCalledWith('exec', {
      ttlSeconds: 120,
      createdByExecutionId: undefined,
      additionalCapabilities: ['execution.report'],
      capabilities: ['execution.report'],
    })
  })

  it('reports an issuance failure', async () => {
    const issue = vi.fn(async () => ({ data: null, error: 'denied' }))
    const result = await issueLaunchToken({
      launch: launchWith(issue),
      executionId: 'exec',
      parentExecutionId: null,
      maxRuntimeMs: undefined,
      warnings: [],
    })
    expect(result).toEqual({
      ok: false,
      error: 'delegation token issuance failed: denied',
    })
  })
})
