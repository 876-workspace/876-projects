import { describe, expect, it, vi } from 'vitest'
import type { PathHolder, PathIndex } from '@876/projects/path-claims'

import { LocalPathIndex } from './path-index.js'
import type { GitRunner } from './uncommitted.js'

const git: GitRunner = async (_cwd, args) => {
  if (args[0] === 'rev-parse' && args[1] === '--show-toplevel') return '/repo\n'
  if (args[0] === 'remote') return 'git@github.com:acme/repo.git\n'
  if (args[0] === 'rev-parse') return 'main\n'
  return undefined
}

const holder = (patch: Partial<PathHolder> = {}): PathHolder => ({
  kind: 'issue',
  issueIdentifier: 'PROJ-7',
  executionId: 'ex_other',
  parentExecutionId: null,
  runId: 'run_other',
  ownerUserId: null,
  ownerName: 'Bea',
  harness: null,
  accountLabel: null,
  machineId: null,
  machineLabel: null,
  machinePrivate: false,
  checkout: null,
  repository: 'github.com/acme/repo',
  branch: 'main',
  paths: ['apps/api/**'],
  startedAt: 1000,
  lastSeenAt: 1000,
  ...patch,
})
const index = (holders: PathHolder[], version = 'v1'): PathIndex => ({
  version,
  viewerUserId: 'user_a',
  holders,
})
const own = (patch: Partial<PathHolder> = {}) =>
  holder({ executionId: 'ex_me', runId: 'run_me', ownerUserId: 'user_a', ownerName: 'Ann', paths: ['sdk/**'], ...patch })

function build(holders: PathHolder[], serverCheck: any = vi.fn(async () => ({ decision: 'extend' as const, line: null, holder: null, warnings: [] }))) {
  const local = new LocalPathIndex({
    machineId: 'hz-main',
    fetchIndex: async () => index(holders),
    serverCheck: serverCheck as never,
    git,
    now: () => 1_000_000 * 1000,
  })
  local.set(index(holders))
  return { local, serverCheck }
}

describe('LocalPathIndex.check', () => {
  it('allows without a server call when the session has no claim to extend', async () => {
    const { local, serverCheck } = build([holder({ paths: ['sdk/**'] })])
    expect(await local.check({ sessionId: 'ex_me', cwd: '/repo', paths: ['/repo/apps/api/a.ts'] })).toEqual({ decision: 'allow', line: null })
    expect(serverCheck).not.toHaveBeenCalled()
  })

  it('blocks a known claim locally in one line, naming the Issue and the choices, with no server call', async () => {
    const { local, serverCheck } = build([own(), holder()])
    const verdict = await local.check({ sessionId: 'ex_me', cwd: '/repo', paths: ['apps/api/src/a.ts'] })
    expect(verdict.decision).toBe('block')
    expect(verdict.line).toContain('PROJ-7')
    expect(verdict.line).toContain('eight76 wait --issue PROJ-7')
    expect(verdict.line).not.toContain('\n')
    expect(serverCheck).not.toHaveBeenCalled()
  })

  it('extends an unclaimed path with one server call, then answers repeat edits locally', async () => {
    const { local, serverCheck } = build([own()])
    const first = await local.check({ sessionId: 'ex_me', cwd: '/repo', paths: ['/repo/cli/a.ts'] })
    expect(first.decision).toBe('extend')
    expect(serverCheck).toHaveBeenCalledTimes(1)
    expect(serverCheck).toHaveBeenCalledWith('ex_me', expect.objectContaining({ path: 'cli/a.ts', repository: 'github.com/acme/repo', branch: 'main', machineId: 'hz-main' }))
    const again = await local.check({ sessionId: 'ex_me', cwd: '/repo', paths: ['/repo/cli/a.ts'] })
    expect(again.decision).toBe('allow')
    expect(serverCheck).toHaveBeenCalledTimes(1)
  })

  it('answers paths inside the session own claim without asking the server', async () => {
    const { local, serverCheck } = build([own()])
    expect((await local.check({ sessionId: 'ex_me', cwd: '/repo', paths: ['sdk/src/x.ts'] })).decision).toBe('allow')
    expect(serverCheck).not.toHaveBeenCalled()
  })

  it('lets the server veto an extend (another machine won the path)', async () => {
    const { local } = build(
      [own()],
      vi.fn(async () => ({ decision: 'block' as const, line: 'Blocked: PROJ-9 is claimed by Bea.', holder: null, warnings: [] }))
    )
    const verdict = await local.check({ sessionId: 'ex_me', cwd: '/repo', paths: ['cli/a.ts'] })
    expect(verdict).toEqual({ decision: 'block', line: 'Blocked: PROJ-9 is claimed by Bea.' })
  })

  it('fails open when the server call fails, and asks again next time', async () => {
    const serverCheck = vi.fn(async () => {
      throw new Error('timeout')
    })
    const { local } = build([own()], serverCheck as never)
    expect((await local.check({ sessionId: 'ex_me', cwd: '/repo', paths: ['cli/a.ts'] })).decision).toBe('allow')
    await local.check({ sessionId: 'ex_me', cwd: '/repo', paths: ['cli/a.ts'] })
    expect(serverCheck).toHaveBeenCalledTimes(2)
  })

  it('never blocks a worker on its own orchestrator claim', async () => {
    const orchestrator = holder({ executionId: 'ex_boss', paths: ['apps/api/**'] })
    const worker = own({ parentExecutionId: 'ex_boss', paths: [] })
    const { local } = build([orchestrator, worker])
    expect((await local.check({ sessionId: 'ex_me', cwd: '/repo', paths: ['apps/api/src/a.ts'] })).decision).not.toBe('block')
  })

  it('allows paths outside the repository and directories that are not repositories', async () => {
    const { local } = build([own(), holder()])
    expect((await local.check({ sessionId: 'ex_me', cwd: '/repo', paths: ['/etc/hosts'] })).decision).toBe('allow')
    const none = new LocalPathIndex({ machineId: 'm', fetchIndex: async () => null, serverCheck: async () => null, git: async () => undefined })
    expect((await none.check({ sessionId: 'x', cwd: '/tmp', paths: ['a'] })).decision).toBe('allow')
  })

  it('answers in under 50 ms with a warm repository cache', async () => {
    const { local } = build([own(), holder()])
    await local.check({ sessionId: 'ex_me', cwd: '/repo', paths: ['apps/api/a.ts'] })
    const started = performance.now()
    await local.check({ sessionId: 'ex_me', cwd: '/repo', paths: ['apps/api/a.ts'] })
    expect(performance.now() - started).toBeLessThan(50)
  })

  it('sees uncommitted work of another checkout as a claim', async () => {
    const uncommitted = holder({ kind: 'uncommitted', issueIdentifier: null, executionId: null, machineId: 'other', checkout: 'chk_other', paths: ['cli/a.ts'], lastSeenAt: 1_000_000 - 30 })
    const { local } = build([uncommitted])
    const verdict = await local.check({ sessionId: 'ex_me', cwd: '/repo', paths: ['cli/a.ts'] })
    expect(verdict.decision).toBe('block')
    expect(verdict.line).toContain('uncommitted changes')
  })
})

describe('LocalPathIndex index refresh', () => {
  it('fetches the index only when the heartbeat marker moves', async () => {
    const fetchIndex = vi.fn(async () => index([], 'v2'))
    const local = new LocalPathIndex({ machineId: 'm', fetchIndex, serverCheck: async () => null, git })
    await local.onVersion('v2')
    await local.onVersion('v2')
    await local.onVersion(undefined)
    expect(fetchIndex).toHaveBeenCalledTimes(1)
    expect(local.version).toBe('v2')
  })
})

describe('LocalPathIndex.waitForRelease', () => {
  it('resolves at once for an Issue nobody holds', async () => {
    const { local } = build([])
    expect(await local.waitForRelease('PROJ-7', 1000)).toMatchObject({ released: true })
  })
  it('wakes on an index change without polling', async () => {
    const { local } = build([holder()])
    const waiting = local.waitForRelease('PROJ-7', 60_000)
    local.set(index([], 'v2'))
    expect(await waiting).toMatchObject({ released: true })
  })
  it('times out while the claim stands', async () => {
    const { local } = build([holder()])
    expect(await local.waitForRelease('PROJ-7', 20)).toMatchObject({ released: false })
  })
})
