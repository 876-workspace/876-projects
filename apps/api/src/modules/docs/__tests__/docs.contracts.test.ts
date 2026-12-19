import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  tenants: { resolveTenant: vi.fn() },
  projects: { resolveProject: vi.fn() },
  delivery: { listProjectRepositories: vi.fn() },
  software: {
    softwareModuleEnabled: vi.fn(),
    upsertContractEntities: vi.fn(),
  },
}))
vi.mock('../../tenants/index.js', () => mocks.tenants)
vi.mock('../../projects/index.js', () => mocks.projects)
vi.mock('../../delivery/index.js', () => mocks.delivery)
vi.mock('../../software/index.js', () => mocks.software)

import { upsertContracts } from '../docs.contracts.js'

const outcome = {
  created: 1,
  updated: 0,
  unchanged: 0,
  removed: 0,
  restored: 0,
  relations: 0,
  rejected: [],
}
const entity = {
  key: 'sdk:sdk/@876/projects',
  kind: 'sdk' as const,
  name: '@876/projects',
  adapter: 'typescript-sdk',
  container: 'sdk',
  symbol: { path: 'sdk/src/index.ts', name: 'createClient' },
  fingerprint: 'fp1:a',
}
const linked = (...ids: string[]) => ({
  data: ids.map((repositoryId) => ({ repositoryId })),
  error: null,
})

beforeEach(() => {
  vi.resetAllMocks()
  mocks.tenants.resolveTenant.mockResolvedValue({ id: 'ten_1' })
  mocks.projects.resolveProject.mockResolvedValue({ id: 'prj_1' })
  mocks.software.softwareModuleEnabled.mockResolvedValue(true)
  mocks.software.upsertContractEntities.mockResolvedValue(outcome)
})

describe('upsertContracts', () => {
  it('uses the only linked repository and passes a partial run as its containers', async () => {
    mocks.delivery.listProjectRepositories.mockResolvedValue(linked('repo_1'))
    const result = await upsertContracts('org_1', 'PRJ', {
      commit: 'abc',
      containers: ['sdk'],
      entities: [entity],
    })
    expect(result.error).toBeNull()
    expect(result.data).toEqual({
      object: 'projects.docs-contracts',
      repositoryId: 'repo_1',
      ...outcome,
    })
    expect(mocks.software.upsertContractEntities).toHaveBeenCalledWith(
      'ten_1',
      'prj_1',
      'repo_1',
      'abc',
      [entity],
      { scopeContainers: ['sdk'] }
    )
  })

  it('needs repositoryId when the project links several, and refuses one it does not link', async () => {
    mocks.delivery.listProjectRepositories.mockResolvedValue(
      linked('repo_1', 'repo_2')
    )
    const several = await upsertContracts('org_1', 'PRJ', {
      commit: 'abc',
      entities: [],
    })
    expect(several.error?.code).toBe('projects/project-repository-not-found')
    expect(several.error?.message).toBe(
      'This project links more than one repository; pass repositoryId.'
    )
    const foreign = await upsertContracts('org_1', 'PRJ', {
      repositoryId: 'repo_9',
      commit: 'abc',
      entities: [],
    })
    expect(foreign.error?.code).toBe('projects/project-repository-not-found')
    const chosen = await upsertContracts('org_1', 'PRJ', {
      repositoryId: 'repo_2',
      commit: 'abc',
      entities: [],
    })
    expect(chosen.data?.repositoryId).toBe('repo_2')
    expect(mocks.software.upsertContractEntities).toHaveBeenCalledTimes(1)
    expect(mocks.software.upsertContractEntities.mock.calls[0]?.[5]).toEqual({})
  })

  it('refuses when the project links no repository or software is off', async () => {
    mocks.delivery.listProjectRepositories.mockResolvedValue(linked())
    const none = await upsertContracts('org_1', 'PRJ', {
      commit: 'abc',
      entities: [],
    })
    expect(none.error?.message).toBe(
      'Link a repository to this project before storing discovered contracts.'
    )
    mocks.software.softwareModuleEnabled.mockResolvedValue(false)
    const off = await upsertContracts('org_1', 'PRJ', {
      commit: 'abc',
      entities: [],
    })
    expect(off.error?.code).toBe('projects/software-disabled')
    expect(mocks.software.upsertContractEntities).not.toHaveBeenCalled()
  })
})
