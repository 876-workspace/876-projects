import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { daemonPaths } from '@876/projects/agent-daemon'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { Engine } from './engine.js'
import { Journal } from './journal.js'
import { findWorkerAgyHubs, type ProcessTable } from './observer.js'
import { Outbox } from './outbox.js'
import { emptyState } from './state.js'

const waitFor = async (check: () => boolean, ms = 4000) => {
  const deadline = Date.now() + ms
  while (Date.now() < deadline) {
    if (check()) return
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
  throw new Error('Timed out waiting for condition')
}

let home: string
const engines: Engine[] = []

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), '876-agy-hub-'))
})

afterEach(async () => {
  for (const engine of engines.splice(0)) await engine.stop()
  await rm(home, { recursive: true, force: true })
})

describe('agy --hub cleanup when managed worker ends', () => {
  it('matches detached worker hubs by executionId or unshared cwd and includes their MCP children while skipping other live workers hubs', () => {
    const table: ProcessTable = new Map([
      [
        5001,
        {
          pid: 5001,
          ppid: 1,
          pgid: 5001,
          sid: 5001,
          startTime: '2000',
          name: 'agy.real',
          args: ['/root/.local/bin/agy.real', '--hub'],
          cpuSeconds: 0,
          cpuPercent: null,
          rssBytes: 80 * 1024 * 1024,
          elapsedSeconds: 5,
          cwd: '/root/wt/worker-a',
          env: { PROJECTS_EXECUTION_ID: 'agex_a' },
        },
      ],
      [
        5002,
        {
          pid: 5002,
          ppid: 5001,
          pgid: 5001,
          sid: 5001,
          startTime: '2001',
          name: 'node',
          args: ['node', '/root/projects/876-projects/mcp/dist/index.js'],
          cpuSeconds: 0,
          cpuPercent: null,
          rssBytes: 180 * 1024 * 1024,
          elapsedSeconds: 4,
          cwd: '/root/wt/worker-a',
          env: { PROJECTS_EXECUTION_ID: 'agex_a' },
        },
      ],
      // Another live agy session's hub in a different worktree must NOT match
      [
        6000,
        {
          pid: 6000,
          ppid: 1,
          pgid: 6000,
          sid: 6000,
          startTime: '2100',
          name: 'agy.real',
          args: ['/root/.local/bin/agy.real', '--print', 'other'],
          cpuSeconds: 0,
          cpuPercent: null,
          rssBytes: 200 * 1024 * 1024,
          elapsedSeconds: 3,
          cwd: '/root/wt/worker-b',
          env: { PROJECTS_EXECUTION_ID: 'agex_b' },
        },
      ],
      [
        6001,
        {
          pid: 6001,
          ppid: 1,
          pgid: 6001,
          sid: 6001,
          startTime: '2101',
          name: 'agy.real',
          args: ['/root/.local/bin/agy.real', '--hub'],
          cpuSeconds: 0,
          cpuPercent: null,
          rssBytes: 80 * 1024 * 1024,
          elapsedSeconds: 2,
          cwd: '/root/wt/worker-b',
          env: {},
        },
      ],
    ])

    const matched = findWorkerAgyHubs(table, {
      pid: 4999,
      startTime: '1999',
      executionId: 'agex_a',
      cwd: '/root/wt/worker-a',
    })
    expect(matched.map((p) => p.pid).sort((a, b) => a - b)).toEqual([5001, 5002])
  })

  it('stops a managed agy worker hub and its MCP child immediately when the worker exits', async () => {
    const paths = daemonPaths(home)
    await mkdir(paths.runs, { recursive: true })
    const journal = new Journal(paths)
    const outbox = new Outbox(paths.outbox, async () => ({ ok: true }), {
      now: Date.now,
      warn: () => {},
      onError: () => {},
      onDelivered: () => {},
    })

    const hubPid = 71001
    const mcpPid = 71002
    const otherHubPid = 72001
    const liveTable: ProcessTable = new Map([
      [
        hubPid,
        {
          pid: hubPid,
          ppid: 1,
          pgid: hubPid,
          sid: hubPid,
          startTime: '9999999999999',
          name: 'agy.real',
          args: ['/root/.local/bin/agy.real', '--hub'],
          cpuSeconds: 0,
          cpuPercent: null,
          rssBytes: 90 * 1024 * 1024,
          elapsedSeconds: 1,
          cwd: home,
          env: { PROJECTS_EXECUTION_ID: 'agex_agy_hub' },
        },
      ],
      [
        mcpPid,
        {
          pid: mcpPid,
          ppid: hubPid,
          pgid: mcpPid,
          sid: hubPid,
          startTime: '9999999999999',
          name: 'node',
          args: ['node', '/root/projects/876-projects/mcp/dist/index.js'],
          cpuSeconds: 0,
          cpuPercent: null,
          rssBytes: 170 * 1024 * 1024,
          elapsedSeconds: 1,
          cwd: home,
          env: { PROJECTS_EXECUTION_ID: 'agex_agy_hub' },
        },
      ],
      [
        otherHubPid,
        {
          pid: otherHubPid,
          ppid: 1,
          pgid: otherHubPid,
          sid: otherHubPid,
          startTime: '9999999999999',
          name: 'agy.real',
          args: ['/root/.local/bin/agy.real', '--hub'],
          cpuSeconds: 0,
          cpuPercent: null,
          rssBytes: 90 * 1024 * 1024,
          elapsedSeconds: 1,
          cwd: '/some/other/worktree',
          env: { PROJECTS_EXECUTION_ID: 'agex_other' },
        },
      ],
    ])

    const signaled: { pid: number; signal: NodeJS.Signals }[] = []
    const engine = new Engine({
      homeDir: home,
      paths,
      machineId: 'machine_1',
      state: emptyState(),
      journal,
      outbox,
      api: () => null,
      log: () => {},
      readMeminfo: async () => `MemAvailable: ${8000 * 1024} kB\n`,
      readPressure: async () => 'some avg10=0.00',
      processTable: async () => new Map(liveTable),
      verifyProcessStartTime: async (pid) => liveTable.get(pid)?.startTime ?? null,
      signalProcess: (pid, signal) => {
        signaled.push({ pid, signal })
        const abs = Math.abs(pid)
        if (abs === hubPid) liveTable.delete(hubPid)
        if (abs === mcpPid) liveTable.delete(mcpPid)
      },
      timing: {
        pollMs: 25,
        scanMs: 60_000,
        heartbeatMs: 60_000,
        admissionMs: 60_000,
        leftoverGraceMs: 60_000, // Must NOT wait 60s for hub leftovers
        killGraceMs: 200,
        reportWaitMs: 20,
        reportPollMs: 5,
      },
    })
    engines.push(engine)
    await engine.start()

    await engine.launch({
      executionId: 'agex_agy_hub',
      cwd: home,
      env: {},
      command: [process.execPath, '-e', 'setTimeout(() => process.exit(0), 60)'],
      harness: 'agy',
      minMemoryMb: 100,
    })

    await waitFor(
      () => engine.state.entries['exec:agex_agy_hub']?.phase === 'finalized'
    )

    const targetPids = signaled.map((s) => Math.abs(s.pid))
    expect(targetPids).toContain(hubPid)
    expect(targetPids).toContain(mcpPid)
    expect(targetPids).not.toContain(otherHubPid)
    expect(engine.state.entries['exec:agex_agy_hub']?.exit?.code).toBe(0)
  })
})
