import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  resolve: vi.fn(),
  list: vi.fn(),
}))
vi.mock('../delivery/index.js', () => ({ resolveEnabledTenant: mocks.resolve }))
vi.mock('./issue-claim.reads.js', () => ({ listProjectClaims: mocks.list }))

import { listClaims } from './issue-claim.list.js'

beforeEach(() => {
  mocks.resolve.mockReset().mockResolvedValue({ data: { id: 't_1' }, error: null })
  mocks.list.mockReset().mockResolvedValue([])
})

describe('listClaims permissions', () => {
  it('returns nothing for a Project the caller cannot read', async () => {
    await listClaims('org', { projectId: 'p_hidden' }, new Set(['p_open']))
    expect(mocks.list.mock.calls[0]![1]).toEqual([])
  })
  it('limits an unfiltered list to readable Projects', async () => {
    await listClaims('org', {}, new Set(['p_open']))
    expect(mocks.list.mock.calls[0]![1]).toEqual(['p_open'])
  })
  it('reads a readable Project, and everything for an unrestricted caller', async () => {
    await listClaims('org', { projectId: 'p_open' }, new Set(['p_open']))
    expect(mocks.list.mock.calls[0]![1]).toEqual(['p_open'])
    await listClaims('org', {})
    expect(mocks.list.mock.calls[1]![1]).toBeUndefined()
  })
})
