import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ getConnection: vi.fn(), provider: vi.fn() }))
vi.mock('../external-work-items.repository.js', () => ({
  getConnection: mocks.getConnection,
}))
vi.mock('../../../providers/github/github-issues.js', async (original) => ({
  ...(await original<
    typeof import('../../../providers/github/github-issues.js')
  >()),
  createGitHubIssueProvider: mocks.provider,
}))

import { connectedProvider } from '../external-work-items.context.js'

const base = { installationId: '7', githubRepositoryId: '88' }

beforeEach(() => {
  vi.resetAllMocks()
  mocks.provider.mockResolvedValue({ repository: {} })
})

describe('connectedProvider after removal', () => {
  it.each([
    [
      'uninstalled repository',
      { enabled: false, removedAt: 5n, installation: { state: 'active' } },
    ],
    [
      'removed installation',
      { enabled: true, removedAt: null, installation: { state: 'removed' } },
    ],
    [
      'suspended installation',
      { enabled: true, removedAt: null, installation: { state: 'suspended' } },
    ],
  ])(
    'blocks provider writes for a %s with a typed error',
    async (_name, state) => {
      mocks.getConnection.mockResolvedValue({ ...base, ...state })
      const result = await connectedProvider('t1', 'repo1')
      expect(result).toMatchObject({
        code: 'projects/github-integration-removed',
      })
      expect(mocks.provider).not.toHaveBeenCalled()
    }
  )

  it('still allows reads of retained history and active writes', async () => {
    mocks.getConnection.mockResolvedValue({
      ...base,
      enabled: false,
      removedAt: 5n,
      installation: { state: 'removed' },
    })
    expect(await connectedProvider('t1', 'repo1', 'read')).toEqual({
      repository: {},
    })
    mocks.getConnection.mockResolvedValue({
      ...base,
      enabled: true,
      removedAt: null,
      installation: { state: 'active' },
    })
    expect(await connectedProvider('t1', 'repo1')).toEqual({ repository: {} })
  })
})
