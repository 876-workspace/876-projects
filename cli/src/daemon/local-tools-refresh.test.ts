import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  createLocalToolsRefresher,
  formatRefreshRecord,
  HostBusyError,
  readRefreshRecord,
  recordRestartAttempt,
  startLocalToolsRefresh,
} from './local-tools-refresh.js'

const BUILT = 'a'.repeat(40)
const HEAD = 'b'.repeat(40)

let dir: string
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'refresh-'))
})
afterEach(() => rm(dir, { recursive: true, force: true }))

function setup(
  opts: {
    branch?: string
    dirty?: string
    changed?: string
    head?: string
    failOn?: string
    lockBusy?: boolean
    projectRef?: string
    pin?: string
    pinned?: string
    repo?: string
    source?: string
    launcher?: string
  } = {}
) {
  const calls: string[] = []
  const run = vi.fn(async (file: string, args: string[], _cwd?: string) => {
    const line = [file, ...args].join(' ')
    calls.push(line)
    if (opts.failOn && line.startsWith(opts.failOn)) throw new Error('boom')
    if (line === 'git rev-parse origin/main') return `${opts.head ?? HEAD}\n`
    if (opts.pin && line === `git rev-parse --verify ${opts.pin}^{commit}`) {
      if (!opts.pinned) throw new Error('unknown revision')
      return `${opts.pinned}\n`
    }
    if (line === 'git rev-parse HEAD')
      return `${opts.pinned ?? opts.head ?? HEAD}\n`
    if (line === 'git rev-parse --abbrev-ref HEAD')
      return `${opts.branch ?? 'main'}\n`
    if (line.startsWith('git status')) return opts.dirty ?? ''
    if (line.startsWith('git diff')) return opts.changed ?? 'cli/src/a.ts\n'
    return ''
  })
  const logs: string[] = []
  const withLock = vi.fn(async <T>(work: () => Promise<T>) => {
    if (opts.lockBusy) throw new HostBusyError()
    return work()
  })
  const check = createLocalToolsRefresher({
    repo: opts.repo ?? dir,
    ...(opts.source ? { source: opts.source } : {}),
    ...(opts.pin ? { pin: opts.pin } : {}),
    ...(opts.launcher ? { launcher: opts.launcher } : {}),
    projectRef: opts.projectRef,
    daemonDir: dir,
    run,
    withLock: withLock as <T>(work: () => Promise<T>) => Promise<T>,
    log: (m) => logs.push(m),
    now: () => 1000,
  })
  return { calls, logs, withLock, check, run }
}

const seedBuilt = async () => {
  const { writeFile } = await import('node:fs/promises')
  await writeFile(
    join(dir, 'local-tools-refresh.json'),
    JSON.stringify({ builtSha: BUILT, result: 'ok' })
  )
}

describe('local tools refresh', () => {
  it('refreshes on a clean main tree with a relevant change', async () => {
    await seedBuilt()
    const t = setup()
    expect(await t.check()).toBe('refreshed')
    expect(t.withLock).toHaveBeenCalledOnce()
    const steps = t.calls.filter(
      (c) =>
        !c.startsWith('git rev') &&
        !c.startsWith('git diff') &&
        !c.startsWith('git status') &&
        !c.startsWith('git fetch')
    )
    expect(steps).toEqual([
      `git merge --ff-only ${HEAD}`,
      'pnpm install --frozen-lockfile',
      'pnpm agent-tools:build',
      'eight76 mcp sync',
    ])
    const record = await readRefreshRecord(dir)
    expect(record).toMatchObject({ builtSha: HEAD, result: 'ok', at: 1000 })
    expect(formatRefreshRecord(record)).toContain('built bbbbbbbbbbbb')
  })

  it.each([
    ['refresh', {}, 'refreshed'],
    ['failed refresh', { failOn: 'pnpm install' }, 'failed'],
  ])('keeps the restart attempt through a %s', async (_name, opts, outcome) => {
    await seedBuilt()
    await recordRestartAttempt(dir, BUILT)
    expect(await readRefreshRecord(dir)).toMatchObject({ builtSha: BUILT })
    expect(await setup(opts).check()).toBe(outcome)
    expect((await readRefreshRecord(dir)).restartAttemptedSha).toBe(BUILT)
  })

  it('skips a dirty tree without touching it', async () => {
    await seedBuilt()
    const t = setup({ dirty: ' M cli/x.ts\n' })
    expect(await t.check()).toBe('skipped')
    expect(await t.check()).toBe('skipped')
    expect(t.logs).toHaveLength(1)
    expect(t.logs[0]).toContain('uncommitted')
    expect(t.calls.some((c) => c.startsWith('git pull'))).toBe(false)
    expect(t.withLock).not.toHaveBeenCalled()
  })

  it('skips when the tools checkout is on a named branch other than main', async () => {
    await seedBuilt()
    const t = setup({ branch: 'feature/x' })
    expect(await t.check()).toBe('skipped')
    expect(t.logs[0]).toContain('feature/x')
    expect(t.calls.some((c) => c.startsWith('git merge') || c.startsWith('git checkout'))).toBe(false)
  })

  it('moves its own detached checkout to origin/main and rebuilds it', async () => {
    await seedBuilt()
    const t = setup({ branch: 'HEAD' })
    expect(await t.check()).toBe('refreshed')
    expect(t.calls).toContain(`git checkout --detach ${HEAD}`)
    expect(t.run.mock.calls.every(([, , cwd]) => cwd === dir)).toBe(true)
  })

  it('creates the tools checkout from the shared checkout and never builds in the shared one', async () => {
    await seedBuilt()
    const shared = join(dir, 'shared')
    const { mkdir } = await import('node:fs/promises')
    await mkdir(shared)
    const tools = join(dir, 'tools')
    const t = setup({ repo: tools, source: shared, branch: 'HEAD' })
    t.run.mockImplementation(async (file: string, args: string[], cwd?: string) => {
      const line = [file, ...args].join(' ')
      t.calls.push(`${cwd === shared ? 'shared' : 'tools'}: ${line}`)
      if (line.startsWith('git worktree add')) await mkdir(tools)
      if (line === 'git rev-parse origin/main' || line === 'git rev-parse HEAD') return `${HEAD}\n`
      if (line === 'git rev-parse --abbrev-ref HEAD') return 'HEAD\n'
      if (line.startsWith('git diff')) return 'cli/src/a.ts\n'
      return ''
    })
    expect(await t.check()).toBe('refreshed')
    expect(t.calls.filter((c) => c.startsWith('shared:'))).toEqual([
      'shared: git fetch origin main',
      `shared: git worktree add --detach ${tools} origin/main`,
    ])
    expect(t.calls).toContain('tools: pnpm agent-tools:build')
    expect(t.logs).toContain(`local tools refresh: created ${tools} from ${shared}`)
  })

  it('builds the pinned commit instead of origin/main', async () => {
    await seedBuilt()
    const pinned = 'd'.repeat(40)
    const t = setup({ pin: 'v-pinned', pinned })
    expect(await t.check()).toBe('refreshed')
    expect(t.calls).toContain(`git checkout --detach ${pinned}`)
    expect(t.calls.some((c) => c.startsWith('git merge'))).toBe(false)
    expect(await readRefreshRecord(dir)).toMatchObject({ builtSha: pinned })
    const again = setup({ pin: 'v-pinned', pinned })
    expect(await again.check()).toBe('up-to-date')
  })

  it('builds nothing when the pin does not resolve', async () => {
    await seedBuilt()
    const t = setup({ pin: 'missing-ref' })
    expect(await t.check()).toBe('skipped')
    expect(t.logs.some((line) => line.includes('missing-ref'))).toBe(true)
    expect(t.withLock).not.toHaveBeenCalled()
  })

  it('says once when the installed launcher runs another checkout', async () => {
    await seedBuilt()
    const { writeFile } = await import('node:fs/promises')
    const launcher = join(dir, 'eight76')
    await writeFile(launcher, "#!/usr/bin/env bash\nrecorded='/root/projects/876-projects'\n")
    const t = setup({ launcher, head: BUILT })
    await t.check()
    await t.check()
    const notes = t.logs.filter((line) => line.includes('/root/projects/876-projects'))
    expect(notes).toHaveLength(1)
    expect(notes[0]).toContain(join(dir, 'scripts', 'agent-tools', 'install.sh'))
  })

  it('skips changes outside the tool sources', async () => {
    await seedBuilt()
    const t = setup({ changed: 'docs/a.md\napps/api/x.ts\n' })
    expect(await t.check()).toBe('irrelevant')
    expect(t.withLock).not.toHaveBeenCalled()
  })

  it('does nothing when origin has not moved', async () => {
    await seedBuilt()
    const t = setup({ head: BUILT })
    expect(await t.check()).toBe('up-to-date')
  })

  it('records a failure and does not retry until origin moves', async () => {
    await seedBuilt()
    const t = setup({ failOn: 'pnpm agent-tools:build' })
    expect(await t.check()).toBe('failed')
    const record = await readRefreshRecord(dir)
    expect(record).toMatchObject({
      builtSha: BUILT,
      result: 'failed',
      failedSha: HEAD,
    })
    expect(record.error).toContain('boom')
    expect(await t.check()).toBe('failed-before')
    expect(t.withLock).toHaveBeenCalledOnce()

    const moved = setup({ head: 'c'.repeat(40) })
    expect(await moved.check()).toBe('refreshed')
    expect(await readRefreshRecord(dir)).toMatchObject({
      result: 'ok',
      failedSha: null,
    })
  })

  it('runs eight76 knowledge sync when origin/main moves with ADR or glossary changes, even outside tool paths', async () => {
    await seedBuilt()
    const t = setup({ changed: 'GLOSSARY.md\n.agents/adr/0001-choice.md\n' })
    expect(await t.check()).toBe('irrelevant')
    expect(t.calls).toContain(
      `eight76 knowledge sync --repo ${dir} --branch origin/main`
    )
    expect(t.withLock).not.toHaveBeenCalled()
    expect(await readRefreshRecord(dir)).toMatchObject({
      knowledgeSyncedSha: HEAD,
    })
  })

  it('still syncs knowledge from origin/main when working tree is dirty and logs sync failures without blocking tools refresh', async () => {
    await seedBuilt()
    const dirtyRun = setup({
      dirty: ' M cli/x.ts\n',
      changed: '.agents/adr/0002-choice.md\ncli/src/a.ts\n',
    })
    expect(await dirtyRun.check()).toBe('skipped')
    expect(dirtyRun.calls).toContain(
      `eight76 knowledge sync --repo ${dir} --branch origin/main`
    )

    await seedBuilt()
    const failingKnowledge = setup({
      changed: 'GLOSSARY.md\ncli/src/a.ts\n',
      failOn: 'eight76 knowledge sync',
    })
    expect(await failingKnowledge.check()).toBe('refreshed')
    expect(
      failingKnowledge.logs.some((line) =>
        line.includes('knowledge sync failed')
      )
    ).toBe(true)
  })

  it('passes the configured project to catalog sync', async () => {
    await seedBuilt()
    const t = setup({ changed: 'cli/package.json\n', projectRef: 'PROJ' })
    expect(await t.check()).toBe('refreshed')
    expect(t.calls).toContain(
      `eight76 software sync --repo ${dir} --branch origin/main --project PROJ`
    )
    expect(await readRefreshRecord(dir)).toMatchObject({ catalogSyncedSha: HEAD })
  })

  it('keeps refreshing tools without claiming a catalog sync when no project is known', async () => {
    await seedBuilt()
    const t = setup({ changed: 'cli/package.json\n' })
    expect(await t.check()).toBe('refreshed')
    expect(t.calls.some((call) => call.startsWith('eight76 software sync'))).toBe(false)
    expect(t.logs.some((line) => line.includes('EIGHT76_LOCAL_TOOLS_PROJECT'))).toBe(true)
    expect(await readRefreshRecord(dir)).toMatchObject({ catalogSyncedSha: null })
  })

  it('logs the missing catalog project once, even between other skip notices', async () => {
    await seedBuilt()
    const t = setup({ changed: 'cli/package.json\n', branch: 'feature/x' })
    for (let tick = 0; tick < 4; tick++) await t.check()
    expect(
      t.logs.filter((line) => line.includes('EIGHT76_LOCAL_TOOLS_PROJECT'))
    ).toHaveLength(1)
    expect(t.logs.filter((line) => line.includes('feature/x'))).toHaveLength(1)
  })

  it('records nothing as a failure when an agent-tools build holds the lock', async () => {
    await seedBuilt()
    const t = setup({ lockBusy: true })
    expect(await t.check()).toBe('skipped')
    expect(t.logs.some((l) => l.includes('build in progress'))).toBe(true)
    const record = await readRefreshRecord(dir)
    expect(record.result).toBe('ok')
    expect(record.failedSha).toBeNull()
    expect(await t.check()).toBe('skipped')
  })
})

describe('the periodic check', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it.each([
    ['nothing moved', async () => 'up-to-date' as const],
    ['the check failed', async () => Promise.reject(new Error('boom'))],
  ])('looks for a restart after every tick when %s', async (_name, check) => {
    const afterCheck = vi.fn(async () => undefined)
    const stop = startLocalToolsRefresh(check, vi.fn(), afterCheck)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(afterCheck).toHaveBeenCalledOnce()
    await vi.advanceTimersByTimeAsync(5 * 60_000)
    expect(afterCheck).toHaveBeenCalledTimes(2)
    stop()
  })

  it('does not look for a restart once the daemon is stopping', async () => {
    let finish!: (outcome: 'up-to-date') => void
    const afterCheck = vi.fn(async () => undefined)
    const stop = startLocalToolsRefresh(
      () => new Promise((resolve) => (finish = resolve)),
      vi.fn(),
      afterCheck
    )
    await vi.advanceTimersByTimeAsync(60_000)
    stop()
    finish('up-to-date')
    await vi.advanceTimersByTimeAsync(0)
    expect(afterCheck).not.toHaveBeenCalled()
  })
})
