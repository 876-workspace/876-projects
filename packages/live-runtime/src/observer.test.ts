import { mkdtemp, readFile, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import {
  ObserverSupervisor,
  observeHarnessProcess,
  resolveProcessObserverCommand,
  sweepStaleObservers,
} from './observer'
import { readProcessBirth } from './attach'

const NODE = process.execPath

async function waitFor(
  condition: () => boolean | Promise<boolean>,
  timeoutMs = 5000
): Promise<void> {
  const start = Date.now()
  for (;;) {
    if (await condition()) return
    if (Date.now() - start > timeoutMs)
      throw new Error('timed out waiting for condition')
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
}

describe('ObserverSupervisor', () => {
  it('starts a child, reports alive, and stops it', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'live-observer-'))
    const supervisor = new ObserverSupervisor({
      command: NODE,
      args: ['-e', 'setTimeout(() => {}, 30000)'],
      env: {},
      pidFile: join(dir, 'child.pid'),
    })
    expect(supervisor.start()).toBe(true)
    expect(supervisor.isAlive()).toBe(true)
    expect(supervisor.uptimeMs()).toBeGreaterThanOrEqual(0)
    await waitFor(async () => {
      try {
        await readFile(join(dir, 'child.pid'), 'utf8')
        return true
      } catch {
        return false
      }
    })
    supervisor.stop()
    expect(supervisor.isAlive()).toBe(false)
  })

  it('does not duplicate a running child', async () => {
    const supervisor = new ObserverSupervisor({
      command: NODE,
      args: ['-e', 'setTimeout(() => {}, 30000)'],
      env: {},
    })
    expect(supervisor.start()).toBe(true)
    expect(supervisor.start()).toBe(true)
    supervisor.stop()
  })

  it('reports exits with the code', async () => {
    const onExit = vi.fn()
    const supervisor = new ObserverSupervisor(
      { command: NODE, args: ['-e', 'process.exit(3)'], env: {} },
      { onExit }
    )
    expect(supervisor.start()).toBe(true)
    await waitFor(() => !supervisor.isAlive())
    await waitFor(() => onExit.mock.calls.length > 0)
    expect(onExit).toHaveBeenCalledWith(3, null)
  })

  it('surfaces unknown commands as quick exits without throwing', async () => {
    const supervisor = new ObserverSupervisor({
      command: '/nonexistent/876-nope',
      args: [],
      env: {},
    })
    expect(() => supervisor.start()).not.toThrow()
    await waitFor(() => !supervisor.isAlive())
    supervisor.stop()
  })
})

describe('sweepStaleObservers', () => {
  it('kills live orphans and unlinks stale pidfiles', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'live-sweep-'))
    const pidDir = join(dir, 'observers')
    await mkdir(pidDir, { recursive: true })
    const supervisor = new ObserverSupervisor({
      command: NODE,
      args: ['-e', 'setTimeout(() => {}, 30000)'],
      env: {},
      pidFile: join(pidDir, 'live.pid'),
    })
    supervisor.start()
    await waitFor(async () => {
      try {
        await readFile(join(pidDir, 'live.pid'), 'utf8')
        return true
      } catch {
        return false
      }
    })
    await writeFile(join(pidDir, 'stale.pid'), '42424242')
    await writeFile(join(pidDir, 'legacy.pid'), String(process.pid))
    await writeFile(join(pidDir, 'notes.txt'), 'ignored')
    const swept = await sweepStaleObservers(pidDir)
    expect(swept).toEqual(['live.pid'])
    await expect(readFile(join(pidDir, 'legacy.pid'), 'utf8')).rejects.toThrow()
    expect(() => process.kill(process.pid, 0)).not.toThrow()
    await waitFor(() => !supervisor.isAlive())
    supervisor.stop()
  })

  it('returns empty for a missing pid directory', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'live-sweep-'))
    await expect(sweepStaleObservers(join(dir, 'nope'))).resolves.toEqual([])
  })
})

describe('observeHarnessProcess', () => {
  it('reports a matching process birth without claiming work activity', async () => {
    const birth = await readProcessBirth(process.pid)
    if (!birth) throw new Error('Linux process birth unavailable')
    const lifetime = new AbortController()
    const heartbeats: boolean[] = []
    await observeHarnessProcess(
      { pid: process.pid, comm: birth.comm, startedAt: birth.startedAt },
      lifetime.signal,
      async (alive) => {
        heartbeats.push(alive)
        lifetime.abort()
      }
    )
    expect(heartbeats).toEqual([true])
  })

  it('reports process disappearance for a changed birth token', async () => {
    const birth = await readProcessBirth(process.pid)
    if (!birth) throw new Error('Linux process birth unavailable')
    const heartbeats: boolean[] = []
    await observeHarnessProcess(
      { pid: process.pid, comm: birth.comm, startedAt: '0' },
      new AbortController().signal,
      async (alive) => {
        heartbeats.push(alive)
      }
    )
    expect(heartbeats).toEqual([false])
  })

  it('builds the self-observe recipe on Linux only', () => {
    expect(
      resolveProcessObserverCommand('linux', '/bin/node', '/bin/broker')
    ).toEqual(['/bin/node', '/bin/broker', 'observe'])
    expect(
      resolveProcessObserverCommand('darwin', '/bin/node', '/bin/broker')
    ).toBeNull()
    expect(
      resolveProcessObserverCommand('win32', '/bin/node', '/bin/broker')
    ).toBeNull()
    expect(
      resolveProcessObserverCommand('linux', '/bin/node', undefined)
    ).toBeNull()
  })
})
