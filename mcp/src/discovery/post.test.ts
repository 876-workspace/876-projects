import { fileURLToPath } from 'node:url'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const observe = vi.hoisted(() => vi.fn())
vi.mock('../project-source-observation.js', () => ({
  observeLocalProjectSource: observe,
}))

import { discoverAndPostContracts } from './post.js'

const repo = fileURLToPath(new URL('./__fixtures__/repo', import.meta.url))

function client(posted: unknown = { data: null, error: null }) {
  return {
    docs: {
      policy: {
        effective: vi.fn(async () => ({
          data: {
            discovery: {
              adapters: {},
              sourceRoots: [],
              excludedPaths: [],
              openapiFiles: [],
              errorPrefixes: [],
              sdkOverrides: {},
            },
          },
          error: null,
        })),
      },
      upsertContracts: vi.fn(async () => posted),
    },
  }
}
const config = { organizationId: 'org_1' } as never

beforeEach(() => {
  observe.mockReset()
  observe.mockResolvedValue({ observation: { vcs: { revision: 'c0ffee' } } })
})

describe('discoverAndPostContracts', () => {
  it('posts a whole-repository run with its commit and summarizes the result', async () => {
    const api = client({
      data: {
        object: 'projects.docs-contracts',
        repositoryId: 'repo_1',
        created: 34,
        updated: 0,
        unchanged: 0,
        removed: 0,
        restored: 0,
        relations: 14,
        rejected: [],
      },
      error: null,
    })
    const line = await discoverAndPostContracts(
      api as never,
      config,
      'prj_1',
      repo
    )
    expect(api.docs.upsertContracts).toHaveBeenCalledTimes(1)
    const [, project, body] = api.docs.upsertContracts.mock
      .calls[0] as never as [
      string,
      string,
      { commit: string; containers?: string[]; entities: unknown[] },
    ]
    expect(project).toBe('prj_1')
    expect(body.commit).toBe('c0ffee')
    expect(body.containers).toBeUndefined()
    expect(body.entities).toHaveLength(42)
    expect(line).toBe(
      'contracts: 42 discovered; 34 new, 0 changed, 0 removed, 14 relations; 1 SDK methods unmatched.'
    )
  })

  it('limits a docs.check run to the touched containers and says nothing outside git', async () => {
    const api = client({
      data: null,
      error: {
        code: 'projects/project-repository-not-found',
        message: 'Link a repository.',
      },
    })
    const line = await discoverAndPostContracts(
      api as never,
      config,
      'prj_1',
      repo,
      {
        changedPaths: ['apps/web/src/app/api/health/route.ts'],
      }
    )
    const body = (
      api.docs.upsertContracts.mock.calls[0] as never as unknown[]
    )[2] as {
      containers: string[]
    }
    expect(body.containers).toEqual(['apps/web'])
    expect(line).toBe(
      'contracts: discovered 7, not stored (Link a repository.).'
    )
    observe.mockResolvedValue({ observation: { vcs: null } })
    expect(
      await discoverAndPostContracts(client() as never, config, 'prj_1', repo)
    ).toBeNull()
    observe.mockResolvedValue({ observation: { vcs: { revision: 'c0ffee' } } })
    expect(
      await discoverAndPostContracts(client() as never, config, 'prj_1', repo, {
        changedPaths: [],
      })
    ).toBeNull()
  })
})
