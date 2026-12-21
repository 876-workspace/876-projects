import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  normalizeRemoteUrl,
  resolveChangeRepository,
  recordExecutionChange,
  recordCommit,
  recordCommits,
  getAttribution,
} from './delivery.attribution.js'
import { prisma } from '../../db/index.js'

type RepoRow = {
  id: string
  tenantId: string
  name: string
  url: string | null
  githubConnection?: { fullName: string; enabled?: boolean } | null
}

type ProjectRepoRow = {
  id: string
  tenantId: string
  projectId: string
  repositoryId: string
  repository?: RepoRow
}

type RunRow = {
  id: string
  tenantId: string
  projectId: string
  title: string
}

type BriefRow = {
  id: string
  tenantId: string
  key: string
  title: string
}

type ExecutionRow = {
  id: string
  tenantId: string
  runId: string
  briefId: string | null
  role: string
  harnessKey: string | null
  modelKey: string | null
  rawModelIdentifier: string | null
  reasoningEffort: string | null
  startedAt: bigint | null
  finishedAt: bigint | null
}

type ChangeRow = {
  id: string
  tenantId: string
  repositoryId: string
  source: string
  runId: string | null
  executionId: string | null
  baseRevision: string | null
  headRevision: string | null
  sourceRef: string
  truncated: boolean
  observedAt: bigint
  invalidatedAt: bigint | null
}

type ChangedPathRow = {
  id: string
  tenantId: string
  changeId: string
  repositoryId: string
  path: string
  oldPath: string | null
  status: string
  observedAt: bigint
}

const store = vi.hoisted(() => ({
  repositories: [] as RepoRow[],
  projectRepositories: [] as ProjectRepoRow[],
  runs: [] as RunRow[],
  briefs: [] as BriefRow[],
  executions: [] as ExecutionRow[],
  changes: [] as ChangeRow[],
  changedPaths: [] as ChangedPathRow[],
}))

vi.mock('../../db/index.js', () => {
  const prismaMock = {
    repository: {
      findFirst: vi.fn(
        async ({ where }: { where: { id?: string; tenantId: string } }) => {
          return (
            store.repositories.find(
              (r) =>
                r.tenantId === where.tenantId &&
                (!where.id || r.id === where.id)
            ) ?? null
          )
        }
      ),
      findMany: vi.fn(
        async ({
          where,
        }: {
          where: { tenantId: string; url?: { not: null } }
        }) => {
          return store.repositories.filter((r) => {
            if (r.tenantId !== where.tenantId) return false
            if (where.url && r.url === null) return false
            return true
          })
        }
      ),
    },
    projectRepository: {
      findMany: vi.fn(
        async ({
          where,
          include,
        }: {
          where: { tenantId: string; projectId: string }
          include?: { repository?: boolean }
        }) => {
          return store.projectRepositories
            .filter(
              (pr) =>
                pr.tenantId === where.tenantId &&
                pr.projectId === where.projectId
            )
            .map((pr) => {
              if (include?.repository) {
                const repo = store.repositories.find(
                  (r) => r.id === pr.repositoryId
                )
                return { ...pr, repository: repo }
              }
              return pr
            })
        }
      ),
    },
    run: {
      findFirst: vi.fn(
        async ({ where }: { where: { id: string; tenantId: string } }) => {
          return (
            store.runs.find(
              (r) => r.id === where.id && r.tenantId === where.tenantId
            ) ?? null
          )
        }
      ),
    },
    brief: {
      findFirst: vi.fn(
        async ({ where }: { where: { id: string; tenantId: string } }) => {
          return (
            store.briefs.find(
              (b) => b.id === where.id && b.tenantId === where.tenantId
            ) ?? null
          )
        }
      ),
    },
    repositoryChange: {
      findMany: vi.fn(
        async ({
          where,
        }: {
          where: { tenantId: string; sourceRef: { in: string[] } }
        }) =>
          store.changes.filter(
            (c) =>
              c.tenantId === where.tenantId &&
              where.sourceRef.in.includes(c.sourceRef)
          )
      ),
      findFirst: vi.fn(
        async ({
          where,
          include,
        }: {
          where: { tenantId: string; executionId?: string; source?: string }
          include?: { changedPaths?: unknown }
        }) => {
          const change = store.changes.find(
            (c) =>
              c.tenantId === where.tenantId &&
              (!where.executionId || c.executionId === where.executionId) &&
              (!where.source || c.source === where.source)
          )
          if (!change) return null
          if (include?.changedPaths) {
            const paths = store.changedPaths.filter(
              (p) => p.changeId === change.id
            )
            return { ...change, changedPaths: paths }
          }
          return change
        }
      ),
      findUnique: vi.fn(
        async ({
          where,
        }: {
          where: { tenantId_sourceRef: { tenantId: string; sourceRef: string } }
        }) => {
          const change = store.changes.find(
            (c) =>
              c.tenantId === where.tenantId_sourceRef.tenantId &&
              c.sourceRef === where.tenantId_sourceRef.sourceRef
          )
          return change ? { id: change.id } : null
        }
      ),
      create: vi.fn(async ({ data }: { data: ChangeRow }) => {
        const row = { ...data }
        store.changes.push(row)
        return row
      }),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string }
          data: Partial<ChangeRow>
        }) => {
          const idx = store.changes.findIndex((c) => c.id === where.id)
          if (idx === -1) throw new Error('Change not found')
          const updated = { ...store.changes[idx], ...data }
          store.changes[idx] = updated
          return updated
        }
      ),
    },
    repositoryChangedPath: {
      create: vi.fn(async ({ data }: { data: ChangedPathRow }) => {
        const row = { ...data }
        store.changedPaths.push(row)
        return row
      }),
      createMany: vi.fn(async ({ data }: { data: ChangedPathRow[] }) => {
        store.changedPaths.push(...data.map((row) => ({ ...row })))
        return { count: data.length }
      }),
      deleteMany: vi.fn(async ({ where }: { where: { changeId: string } }) => {
        const initial = store.changedPaths.length
        store.changedPaths = store.changedPaths.filter(
          (p) => p.changeId !== where.changeId
        )
        return { count: initial - store.changedPaths.length }
      }),
      findMany: vi.fn(
        async ({
          where,
          include,
          orderBy,
          take,
        }: {
          where: {
            tenantId: string
            repositoryId?: string
            path?: string | { in?: string[] }
            change?: {
              source?: string
              runId?: string
              observedAt?: { gte?: bigint }
            }
          }
          include?: { change?: boolean }
          orderBy?: { observedAt?: 'asc' | 'desc' }
          take?: number
        }) => {
          let rows = store.changedPaths.filter((cp) => {
            if (cp.tenantId !== where.tenantId) return false
            if (where.repositoryId && cp.repositoryId !== where.repositoryId)
              return false
            if (typeof where.path === 'string' && cp.path !== where.path)
              return false
            if (
              where.path &&
              typeof where.path === 'object' &&
              where.path.in &&
              !where.path.in.includes(cp.path)
            )
              return false
            if (where.change) {
              const ch = store.changes.find((c) => c.id === cp.changeId)
              if (!ch) return false
              if (where.change.source && ch.source !== where.change.source)
                return false
              if (where.change.runId && ch.runId !== where.change.runId)
                return false
              if (
                where.change.observedAt?.gte !== undefined &&
                ch.observedAt < where.change.observedAt.gte
              )
                return false
            }
            return true
          })

          if (orderBy?.observedAt) {
            rows = [...rows].sort((a, b) =>
              orderBy.observedAt === 'desc'
                ? Number(b.observedAt - a.observedAt)
                : Number(a.observedAt - b.observedAt)
            )
          }

          if (take !== undefined) {
            rows = rows.slice(0, take)
          }

          if (include?.change) {
            return rows.map((r) => ({
              ...r,
              change: store.changes.find((c) => c.id === r.changeId)!,
            }))
          }
          return rows
        }
      ),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn(prismaMock)
    ),
  }
  return { prisma: prismaMock }
})

vi.mock('./delivery.service.js', () => ({
  resolveEnabledTenant: vi.fn(async (orgId: string) => ({
    data: { id: `prjten_${orgId}`, organizationId: orgId },
    error: null,
  })),
  resolveRun: vi.fn(async (tenantId: string, runId: string) => {
    const run = store.runs.find(
      (r) => r.id === runId && r.tenantId === tenantId
    )
    if (!run)
      return {
        data: null,
        error: { code: 'projects/run-not-found', httpStatus: 404 },
      }
    return { data: run, error: null }
  }),
}))

vi.mock('./delivery.repository.js', () => ({
  retrieveExecution: vi.fn(async (tenantId: string, id: string) => {
    return (
      store.executions.find((e) => e.id === id && e.tenantId === tenantId) ??
      null
    )
  }),
}))

describe('attribution API', () => {
  const tenantId = 'prjten_org_1'
  const organizationId = 'org_1'
  const projectId = 'prj_1'
  const repositoryId = 'repo_1'
  const runId = 'imprun_1'
  const briefId = 'impbrf_1'
  const executionId = 'agex_1'

  beforeEach(() => {
    store.repositories = [
      {
        id: repositoryId,
        tenantId,
        name: 'test-repo',
        url: 'https://github.com/Org/Repo.git',
      },
    ]
    store.projectRepositories = [
      {
        id: 'prjrepo_1',
        tenantId,
        projectId,
        repositoryId,
      },
    ]
    store.runs = [
      {
        id: runId,
        tenantId,
        projectId,
        title: 'Attribution Test Run',
      },
    ]
    store.briefs = [
      {
        id: briefId,
        tenantId,
        key: '09a',
        title: 'Attribution API Brief',
      },
    ]
    store.executions = [
      {
        id: executionId,
        tenantId,
        runId,
        briefId,
        role: 'implementer',
        harnessKey: 'agy',
        modelKey: 'gemini-3.8-flash-high',
        rawModelIdentifier: 'gemini-3.8-flash-high',
        reasoningEffort: 'high',
        startedAt: 1700000000n,
        finishedAt: 1700000100n,
      },
      {
        id: 'agex_no_repo',
        tenantId,
        runId: 'imprun_no_repo',
        briefId: null,
        role: 'researcher',
        harnessKey: 'agy',
        modelKey: 'gemini-3.8-flash-high',
        rawModelIdentifier: 'gemini-3.8-flash-high',
        reasoningEffort: null,
        startedAt: 1700000000n,
        finishedAt: null,
      },
    ]
    store.runs.push({
      id: 'imprun_no_repo',
      tenantId,
      projectId: 'prj_no_repo',
      title: 'Run with no repository',
    })
    store.changes = []
    store.changedPaths = []
  })

  // Test 1: normalizeRemoteUrl
  it('normalizes git@, https:// and ssh:// git URLs to host/org/repo', () => {
    expect(normalizeRemoteUrl('git@github.com:Org/Repo.git')).toBe(
      'github.com/Org/Repo'
    )
    expect(normalizeRemoteUrl('https://github.com/Org/Repo')).toBe(
      'github.com/Org/Repo'
    )
    expect(normalizeRemoteUrl('ssh://git@GitHub.com/Org/Repo.git')).toBe(
      'github.com/Org/Repo'
    )
  })

  // Test 2: Execution change
  describe('recordExecutionChange', () => {
    it('records with repository from remoteUrl, replaces paths on repeat, handles no repository and truncation', async () => {
      // 2a. Recorded with the repository from remoteUrl
      const res1 = await recordExecutionChange(organizationId, executionId, {
        remoteUrl: 'git@github.com:Org/Repo.git',
        baseRevision: 'base_rev_1',
        paths: [
          { path: 'src/file1.ts', status: 'added' },
          { path: 'src/file2.ts', status: 'modified' },
        ],
      })
      expect(res1.error).toBeNull()
      expect(res1.data?.recorded).toBe(true)
      const changeId1 = res1.data?.changeId
      expect(changeId1).toBeDefined()

      expect(store.changes).toHaveLength(1)
      expect(store.changes[0].repositoryId).toBe(repositoryId)
      expect(store.changes[0].sourceRef).toBe(`execution-diff:${executionId}`)
      expect(store.changes[0].truncated).toBe(false)
      expect(store.changedPaths).toHaveLength(2)

      // 2b. Repeat replaces paths and keeps one change
      const res2 = await recordExecutionChange(organizationId, executionId, {
        remoteUrl: 'git@github.com:Org/Repo.git',
        baseRevision: 'base_rev_2',
        paths: [{ path: 'src/replacement.ts', status: 'modified' }],
      })
      expect(res2.error).toBeNull()
      expect(res2.data?.recorded).toBe(true)
      expect(res2.data?.changeId).toBe(changeId1)

      expect(store.changes).toHaveLength(1)
      expect(store.changes[0].baseRevision).toBe('base_rev_2')
      expect(store.changedPaths).toHaveLength(1)
      expect(store.changedPaths[0].path).toBe('src/replacement.ts')

      // 2c. No repository gives recorded: false
      const res3 = await recordExecutionChange(organizationId, 'agex_no_repo', {
        remoteUrl: 'https://gitlab.com/unlinked/repo.git',
        baseRevision: null,
        paths: [{ path: 'src/ignored.ts', status: 'modified' }],
      })
      expect(res3.error).toBeNull()
      expect(res3.data?.recorded).toBe(false)
      expect(store.changes).toHaveLength(1) // No new change added

      // 2d. More than 2000 paths gives truncated: true and 2000 rows
      const longPaths = Array.from({ length: 2500 }, (_, i) => ({
        path: `src/generated/file_${i}.ts`,
        status: 'added' as const,
      }))
      const exec2 = 'agex_2'
      store.executions.push({
        ...store.executions[0],
        id: exec2,
      })
      const res4 = await recordExecutionChange(organizationId, exec2, {
        remoteUrl: 'https://github.com/Org/Repo',
        baseRevision: 'base_rev_3',
        paths: longPaths,
      })
      expect(res4.error).toBeNull()
      expect(res4.data?.recorded).toBe(true)
      const change2 = store.changes.find((c) => c.executionId === exec2)
      expect(change2?.truncated).toBe(true)
      const pathsForChange2 = store.changedPaths.filter(
        (p) => p.changeId === change2?.id
      )
      expect(pathsForChange2).toHaveLength(2000)
    })
  })

  // Test 3: Commit
  describe('recordCommit', () => {
    it('records once and is idempotent', async () => {
      const sha = 'abcdef0123456789'
      const committedAt = 1700000500

      const res1 = await recordCommit(organizationId, runId, {
        repositoryId,
        sha,
        committedAt,
        paths: [{ path: 'src/file1.ts', status: 'modified' }],
      })
      expect(res1.error).toBeNull()
      expect(res1.data?.sha).toBe(sha)
      expect(res1.data?.committedAt).toBe(committedAt)

      expect(store.changes).toHaveLength(1)
      expect(store.changes[0].source).toBe('commit')
      expect(store.changes[0].headRevision).toBe(sha)
      expect(store.changes[0].sourceRef).toBe(`commit:${repositoryId}:${sha}`)
      expect(store.changedPaths).toHaveLength(1)

      // Idempotent call
      const res2 = await recordCommit(organizationId, runId, {
        repositoryId,
        sha,
        committedAt: 1700000600,
        paths: [{ path: 'src/file1.ts', status: 'modified' }],
      })
      expect(res2.error).toBeNull()
      expect(res2.data?.id).toBe(res1.data?.id)
      expect(res2.data?.committedAt).toBe(1700000600)

      expect(store.changes).toHaveLength(1)
    })
  })

  describe('recordCommits', () => {
    const commit = (sha: string) => ({
      repositoryId,
      sha,
      committedAt: 1700000500,
      paths: [{ path: `src/${sha}.ts`, status: 'modified' as const }],
    })

    it('writes only the commits a repeat is missing', async () => {
      const first = await recordCommits(organizationId, runId, [
        commit('aaaaaaa1'),
      ])
      expect(first).toEqual({ recorded: 1, error: null })
      store.changes[0]!.invalidatedAt = null

      vi.mocked(prisma.repositoryChange.findUnique).mockClear()
      const second = await recordCommits(organizationId, runId, [
        commit('aaaaaaa1'),
        commit('bbbbbbb2'),
      ])

      expect(second).toEqual({ recorded: 2, error: null })
      expect(store.changes.map((change) => change.headRevision)).toEqual([
        'aaaaaaa1',
        'bbbbbbb2',
      ])
      // The stored commit opens no transaction.
      expect(prisma.repositoryChange.findUnique).toHaveBeenCalledTimes(1)
    })

    it('stops at the first commit with no registered repository', async () => {
      const result = await recordCommits(organizationId, runId, [
        commit('aaaaaaa1'),
        {
          ...commit('bbbbbbb2'),
          repositoryId: undefined,
          remoteUrl: 'https://github.com/other/unregistered.git',
        },
        commit('ccccccc3'),
      ])

      expect(result.recorded).toBe(1)
      expect(result.error?.code).toBe('projects/repository-not-found')
      expect(store.changes).toHaveLength(1)
    })
  })

  // Test 4: Attribution by path
  describe('attribution by path', () => {
    it('returns execution change with later commit in commits, and commit item', async () => {
      const commitSha = 'c0ffee1234567890'
      const execChangeTime = 1700000100
      const commitTime = 1700000200

      // Execution A change on src/x.ts
      await recordExecutionChange(organizationId, executionId, {
        repositoryId,
        baseRevision: 'base_0',
        paths: [{ path: 'src/x.ts', status: 'modified' }],
      })
      // Manually set observedAt to execChangeTime
      store.changes[0].observedAt = BigInt(execChangeTime)
      store.changedPaths[0].observedAt = BigInt(execChangeTime)

      // Later commit on the same Run touching src/x.ts
      await recordCommit(organizationId, runId, {
        repositoryId,
        sha: commitSha,
        committedAt: commitTime,
        paths: [{ path: 'src/x.ts', status: 'modified' }],
      })

      const res = await getAttribution(organizationId, {
        repositoryId,
        path: 'src/x.ts',
      })
      expect(res.error).toBeNull()
      expect(res.data).toBeDefined()

      const data = res.data as { items: Array<Record<string, unknown>> }
      expect(data.items).toHaveLength(2)

      // Newest first: commit item first, then execution item
      const commitItem = data.items.find((it) => it.kind === 'commit')
      const executionItem = data.items.find((it) => it.kind === 'execution')
      expect(commitItem).toBeDefined()
      expect(executionItem).toBeDefined()

      expect(commitItem?.observedAt).toBe(commitTime)
      expect(commitItem?.status).toBe('modified')
      expect(commitItem?.path).toBe('src/x.ts')
      expect((commitItem?.commit as { sha: string }).sha).toBe(commitSha)

      expect(executionItem?.observedAt).toBe(execChangeTime)
      expect(executionItem?.status).toBe('modified')
      expect(executionItem?.path).toBe('src/x.ts')

      // Execution identity fields
      const exec = executionItem?.execution as Record<string, unknown>
      expect(exec).toBeDefined()
      expect(exec.id).toBe(executionId)
      expect(exec.role).toBe('implementer')
      expect(exec.harnessKey).toBe('agy')
      expect(exec.modelKey).toBe('gemini-3.8-flash-high')
      expect(exec.rawModelIdentifier).toBe('gemini-3.8-flash-high')
      expect(exec.reasoningEffort).toBe('high')
      expect(exec.briefId).toBe(briefId)
      expect(exec.runId).toBe(runId)
      expect(exec.startedAt).toBe(1700000000)
      expect(exec.endedAt).toBe(1700000100)

      // Brief and Run identity
      expect((executionItem?.brief as { id: string; key: string }).key).toBe(
        '09a'
      )
      expect((executionItem?.run as { id: string; title: string }).title).toBe(
        'Attribution Test Run'
      )

      // Later commit is in commits array
      const commits = executionItem?.commits as Array<{
        sha: string
        committedAt: number
      }>
      expect(commits).toHaveLength(1)
      expect(commits[0].sha).toBe(commitSha)
      expect(commits[0].committedAt).toBe(commitTime)
    })
  })

  // Test 5: Attribution by execution
  describe('attribution by execution', () => {
    it('lists paths and commits for the execution', async () => {
      const commitSha = 'deadbeef12345678'
      const execChangeTime = 1700000100
      const commitTime = 1700000200

      await recordExecutionChange(organizationId, executionId, {
        repositoryId,
        baseRevision: 'base_0',
        paths: [
          { path: 'src/x.ts', status: 'modified' },
          { path: 'src/y.ts', status: 'added' },
        ],
      })
      store.changes[0].observedAt = BigInt(execChangeTime)
      for (const p of store.changedPaths) p.observedAt = BigInt(execChangeTime)

      await recordCommit(organizationId, runId, {
        repositoryId,
        sha: commitSha,
        committedAt: commitTime,
        paths: [{ path: 'src/x.ts', status: 'modified' }],
      })

      const res = await getAttribution(organizationId, {
        executionId,
      })
      expect(res.error).toBeNull()

      const data = res.data as {
        execution: { id: string; modelKey: string }
        paths: Array<{ path: string; status: string }>
        commits: Array<{ sha: string; committedAt: number }>
      }

      expect(data.execution.id).toBe(executionId)
      expect(data.execution.modelKey).toBe('gemini-3.8-flash-high')
      expect(data.paths).toEqual([
        { path: 'src/x.ts', status: 'modified' },
        { path: 'src/y.ts', status: 'added' },
      ])
      expect(data.commits).toHaveLength(1)
      expect(data.commits[0].sha).toBe(commitSha)
      expect(data.commits[0].committedAt).toBe(commitTime)
    })
  })

  describe('resolveChangeRepository', () => {
    it('matches any linked tenant repository via githubConnection.fullName even when url is null and repo is outside project', async () => {
      store.repositories.push(
        {
          id: 'repo_876_disabled',
          tenantId,
          name: '876',
          url: null,
          githubConnection: { fullName: '876-workspace/876', enabled: false },
        },
        {
          id: 'repo_876_active',
          tenantId,
          name: '876',
          url: null,
          githubConnection: { fullName: '876-workspace/876', enabled: true },
        }
      )

      const matched = await resolveChangeRepository(tenantId, projectId, {
        remoteUrl: 'https://github.com/876-Workspace/876',
      })
      expect(matched?.id).toBe('repo_876_active')

      const bySlug = await resolveChangeRepository(tenantId, projectId, {
        remoteUrl: '876-workspace/876',
      })
      expect(bySlug?.id).toBe('repo_876_active')
    })

    it('returns null instead of binding to the project default repo when explicit remoteUrl does not match', async () => {
      const unmatched = await resolveChangeRepository(tenantId, projectId, {
        remoteUrl: 'https://github.com/other-org/unlinked-repo',
      })
      expect(unmatched).toBeNull()
    })
  })
})
