import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  createLocalToolsRefresher,
  formatRefreshRecord,
  HostBusyError,
  readRefreshRecord,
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
  } = {}
) {
  const calls: string[] = []
  const run = vi.fn(async (file: string, args: string[]) => {
    const line = [file, ...args].join(' ')
    calls.push(line)
    if (opts.failOn && line.startsWith(opts.failOn)) throw new Error('boom')
    if (line === 'git rev-parse origin/main') return `${opts.head ?? HEAD}\n`
    if (line === 'git rev-parse HEAD') return `${opts.head ?? HEAD}\n`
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
    repo: dir,
    projectRef: opts.projectRef,
    daemonDir: dir,
    run,
    withLock: withLock as <T>(work: () => Promise<T>) => Promise<T>,
    log: (m) => logs.push(m),
    now: () => 1000,
  })
  return { calls, logs, withLock, check }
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
      'git pull --ff-only origin main',
      'pnpm install --frozen-lockfile',
      'pnpm agent-tools:build',
      'eight76 mcp sync',
    ])
    const record = await readRefreshRecord(dir)
    expect(record).toMatchObject({ builtSha: HEAD, result: 'ok', at: 1000 })
    expect(formatRefreshRecord(record)).toContain('built bbbbbbbbbbbb')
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

  it('skips when the branch is not main', async () => {
    await seedBuilt()
    const t = setup({ branch: 'feature/x' })
    expect(await t.check()).toBe('skipped')
    expect(t.logs[0]).toContain('feature/x')
    expect(t.calls.some((c) => c.startsWith('git pull'))).toBe(false)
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
