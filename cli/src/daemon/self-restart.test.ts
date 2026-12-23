import type { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  createRestartSpawner,
  maybeRestart,
  type SelfRestartDeps,
} from './self-restart.js'

const RUNNING = 'a'.repeat(40)
const INSTALLED = 'b'.repeat(40)

function setup(overrides: Partial<SelfRestartDeps> = {}) {
  const calls: string[] = []
  let attempt: string | null = null
  const deps: SelfRestartDeps = {
    runningCommit: RUNNING,
    installedCommit: async () => INSTALLED,
    isIdle: () => true,
    attempted: async () => attempt,
    recordAttempt: async (commit) => {
      attempt = commit
      calls.push(`record ${commit}`)
    },
    spawnRestart: () => void calls.push('spawn'),
    log: vi.fn(),
    ...overrides,
  }
  return { deps, calls }
}

describe('maybeRestart', () => {
  it.each<[string, Partial<SelfRestartDeps>, string]>([
    ['the running commit is unknown', { runningCommit: 'unknown' }, 'unknown'],
    ['no build is installed', { installedCommit: async () => null }, 'unknown'],
    [
      'the installed build is running',
      { runningCommit: INSTALLED.slice(0, 8) },
      'current',
    ],
    [
      'the installed build was tried, busy or not',
      { attempted: async () => INSTALLED, isIdle: () => false },
      'already-tried',
    ],
    ['work is starting', { isIdle: () => false }, 'busy'],
  ])('does not restart when %s', async (_name, overrides, outcome) => {
    const { deps, calls } = setup(overrides)
    expect(await maybeRestart(deps)).toBe(outcome)
    expect(calls).toEqual([])
  })

  it('records the attempt before it starts the restart, and tries a commit once', async () => {
    const { deps, calls } = setup()
    expect(await maybeRestart(deps)).toBe('restarting')
    expect(calls).toEqual([`record ${INSTALLED}`, 'spawn'])
    expect(await maybeRestart(deps)).toBe('already-tried')
    expect(calls).toHaveLength(2)
  })

  it('does not start a restart it could not record', async () => {
    const { deps, calls } = setup({
      recordAttempt: async () => {
        throw new Error('disk full')
      },
    })
    await expect(maybeRestart(deps)).rejects.toThrow('disk full')
    expect(calls).toEqual([])
  })

  it('tries again when another build is installed', async () => {
    const { deps, calls } = setup({ attempted: async () => 'c'.repeat(40) })
    expect(await maybeRestart(deps)).toBe('restarting')
    expect(calls).toContain('spawn')
  })

  it('logs a restart that did not take effect once', async () => {
    const commit = 'd'.repeat(40)
    const { deps } = setup({
      installedCommit: async () => commit,
      attempted: async () => commit,
    })
    await maybeRestart(deps)
    await maybeRestart(deps)
    expect(deps.log).toHaveBeenCalledOnce()
  })
})

describe('createRestartSpawner', () => {
  let dir: string
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), '876-restart-'))
  })
  afterEach(() => rm(dir, { recursive: true, force: true }))

  it('starts the launcher detached, without session variables', async () => {
    const child = { on: vi.fn(), unref: vi.fn() }
    const spawnFn = vi.fn(() => child)
    const logFile = join(dir, 'daemon.log')
    createRestartSpawner({
      launcher: '/bin/eight76',
      logFile,
      env: { PATH: '/usr/bin', CLAUDE_CODE_ENTRYPOINT: 'cli' },
      log: vi.fn(),
      exists: () => true,
      spawn: spawnFn as unknown as typeof spawn,
    })()
    expect(spawnFn).toHaveBeenCalledExactlyOnceWith(
      '/bin/eight76',
      ['daemon', 'restart'],
      expect.objectContaining({ detached: true, env: { PATH: '/usr/bin' } })
    )
    expect(child.unref).toHaveBeenCalledOnce()
    expect(await readFile(logFile, 'utf8')).toBe('')
  })

  it('logs and starts nothing when there is no launcher', () => {
    const spawnFn = vi.fn()
    const log = vi.fn()
    createRestartSpawner({
      launcher: join(dir, 'missing'),
      logFile: join(dir, 'daemon.log'),
      env: {},
      log,
      spawn: spawnFn as unknown as typeof spawn,
    })()
    expect(spawnFn).not.toHaveBeenCalled()
    expect(log).toHaveBeenCalledWith(expect.stringContaining('skipped'))
  })
})
