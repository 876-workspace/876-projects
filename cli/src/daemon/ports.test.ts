import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import type { ProcessTable, RawProcess } from './observer.js'
import {
  groupOf,
  parseListeners,
  PortRegistry,
  readListeners,
  socketOwners,
} from './ports.js'

const TCP = `  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode
   0: 00000000:0016 00000000:0000 0A 00000000:00000000 00:00000000 00000000     0        0 1111 1 0000000000000000 100 0 0 10 0
   1: 0100007F:0BB8 00000000:0000 0A 00000000:00000000 00:00000000 00000000     0        0 2222 1 0000000000000000 100 0 0 10 0
   2: 0100007F:0BB8 0100007F:D431 01 00000000:00000000 00:00000000 00000000     0        0 3333 1 0000000000000000 100 0 0 10 0
`

const raw = (pid: number, overrides: Partial<RawProcess> = {}): RawProcess => ({
  pid,
  ppid: 1,
  pgid: pid,
  sid: pid,
  startTime: String(pid * 10),
  name: 'node',
  args: ['node'],
  cpuSeconds: 0,
  cpuPercent: null,
  rssBytes: 0,
  elapsedSeconds: 0,
  cwd: null,
  env: {},
  ...overrides,
})
const table = (...processes: RawProcess[]): ProcessTable =>
  new Map(processes.map((process) => [process.pid, process]))

let dir: string | undefined
const children: ChildProcess[] = []
afterEach(async () => {
  for (const child of children.splice(0)) child.kill('SIGKILL')
  if (dir) await rm(dir, { recursive: true, force: true })
  dir = undefined
})

describe('listeners', () => {
  it('reads only LISTEN sockets with their port and inode', () => {
    expect(parseListeners(TCP)).toEqual([
      { port: 22, inode: '1111' },
      { port: 3000, inode: '2222' },
    ])
  })

  it('matches a process group or session to the managed launch', () => {
    const groups = [
      { leaderPid: 50, leaderStartTime: '1', executionId: 'exe_1' },
    ]
    expect(
      groupOf({ pid: 60, pgid: 50, sid: 50, startTime: '2' }, groups)
        ?.executionId
    ).toBe('exe_1')
    expect(
      groupOf({ pid: 61, pgid: 61, sid: 50, startTime: '2' }, groups)
        ?.executionId
    ).toBe('exe_1')
    expect(
      groupOf({ pid: 62, pgid: 62, sid: 62, startTime: '2' }, groups)
    ).toBeNull()
    expect(
      groupOf({ pid: 50, pgid: 50, sid: 50, startTime: '1' }, groups)
        ?.executionId
    ).toBe('exe_1')
    // The leader's pid now belongs to another process: neither it nor its group is ours.
    const reused = table(raw(50, { startTime: '777' }))
    expect(
      groupOf({ pid: 50, pgid: 50, sid: 50, startTime: '777' }, groups, reused)
    ).toBeNull()
    expect(
      groupOf({ pid: 63, pgid: 50, sid: 50, startTime: '800' }, groups, reused)
    ).toBeNull()
  })

  it.runIf(process.platform === 'linux')(
    'finds the port a child process listens on and its owner',
    async () => {
      const child = spawn(
        process.execPath,
        [
          '-e',
          "require('net').createServer().listen(0, '127.0.0.1', function () { console.log(this.address().port) })",
        ],
        { stdio: ['ignore', 'pipe', 'ignore'] }
      )
      children.push(child)
      const port = await new Promise<number>((resolve) =>
        child.stdout!.once('data', (data) =>
          resolve(Number(String(data).trim()))
        )
      )
      const listener = (await readListeners()).find(
        (entry) => entry.port === port
      )
      expect(listener).toBeDefined()
      const owners = await socketOwners(new Set([listener!.inode]), [
        child.pid!,
      ])
      expect(owners.get(listener!.inode)).toBe(child.pid)
    }
  )
})

describe('PortRegistry', () => {
  it('registers managed and heavy listeners, reports the rest, and forgets exited ones', async () => {
    dir = await mkdtemp(join(tmpdir(), 'ports-'))
    const file = join(dir, 'ports.json')
    let listeners = [
      { port: 3000, inode: 'a' },
      { port: 4000, inode: 'b' },
      { port: 22, inode: 'c' },
    ]
    const registry = new PortRegistry(file, {
      now: () => 5,
      listeners: async () => listeners,
      owners: async () =>
        new Map([
          ['a', 101],
          ['b', 202],
          ['c', 303],
        ]),
      marker: async (pid) => ({
        heavy: pid === 202,
        executionId: pid === 202 ? 'exe_h' : null,
      }),
    })
    const processes = table(
      raw(101, { pgid: 100, sid: 100 }),
      raw(202),
      raw(303, { name: 'sshd' })
    )
    const groups = [
      { leaderPid: 100, leaderStartTime: '1000', executionId: 'exe_run' },
    ]
    expect(await registry.refresh(processes, groups)).toEqual([
      { port: 22, pid: 303, name: 'sshd' },
    ])
    expect(registry.list()).toEqual([
      {
        port: 3000,
        pid: 101,
        startTime: '1010',
        pgid: 100,
        executionId: 'exe_run',
        source: 'run',
        registeredAt: 5,
      },
      {
        port: 4000,
        pid: 202,
        startTime: '2020',
        pgid: 202,
        executionId: 'exe_h',
        source: 'heavy',
        registeredAt: 5,
      },
    ])
    expect(JSON.parse(await readFile(file, 'utf8'))).toHaveLength(2)

    // The heavy listener's process exits; a restarted registry reads the file.
    listeners = [{ port: 3000, inode: 'a' }]
    const reloaded = new PortRegistry(file, {
      listeners: async () => listeners,
      owners: async () => new Map([['a', 101]]),
      marker: async () => ({ heavy: false, executionId: null }),
    })
    await reloaded.refresh(table(raw(101, { pgid: 100, sid: 100 })), groups)
    expect(reloaded.list().map((entry) => entry.port)).toEqual([3000])
  })

  it('reports a port once when it listens on IPv4 and IPv6', async () => {
    dir = await mkdtemp(join(tmpdir(), 'ports-'))
    const registry = new PortRegistry(join(dir, 'ports.json'), {
      listeners: async () => [
        { port: 22, inode: 'a' },
        { port: 22, inode: 'b' },
      ],
      owners: async () =>
        new Map([
          ['a', 303],
          ['b', 303],
        ]),
      marker: async () => ({ heavy: false, executionId: null }),
    })
    expect(await registry.refresh(table(raw(303, { name: 'sshd' })), [])).toEqual(
      [{ port: 22, pid: 303, name: 'sshd' }]
    )
  })

  it('does not trust a reused pid', async () => {
    dir = await mkdtemp(join(tmpdir(), 'ports-'))
    const registry = new PortRegistry(join(dir, 'ports.json'), {
      listeners: async () => [{ port: 3000, inode: 'a' }],
      owners: async () => new Map([['a', 101]]),
      marker: async () => ({ heavy: false, executionId: null }),
    })
    const groups = [
      { leaderPid: 100, leaderStartTime: '1000', executionId: 'exe_run' },
    ]
    await registry.refresh(table(raw(101, { pgid: 100 })), groups)
    // Same pid, new start time: the old entry is dropped, the new process is not ours.
    expect(
      await registry.refresh(
        table(raw(101, { pgid: 101, sid: 101, startTime: '9999' })),
        groups
      )
    ).toEqual([{ port: 3000, pid: 101, name: 'node' }])
    expect(registry.list()).toEqual([])
  })
})
