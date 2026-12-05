import { describe, expect, it, vi } from 'vitest'

import type { CleanupReport, ExecutionBoardOrchestrator } from '@876/projects'
import type { DaemonClient } from '@876/projects/agent-daemon'

import type { DaemonApi } from './api.js'
import {
  commandFleet,
  formatCleanupReport,
  formatExecutionBoard,
} from './fleet-command.js'

const report = (overrides: Partial<CleanupReport> = {}): CleanupReport => ({
  trigger: 'manual',
  runId: null,
  commandId: null,
  startedAt: 1,
  finishedAt: 2,
  actions: [],
  proposals: [],
  kept: [],
  disk: {
    path: '/home/u',
    totalBytes: 100,
    freeBytes: 40,
    usedPercent: 60,
    alert: false,
  },
  ...overrides,
})

function setup(options: { confirm?: boolean } = {}) {
  const logs: string[] = []
  const call = vi.fn(async (method: string) =>
    method === 'fleet.stop'
      ? report({
          trigger: 'stop',
          actions: [{ kind: 'process', target: '7:70', reason: 'stopped: x' }],
        })
      : report({
          proposals: [
            { kind: 'branch', target: '/r old', reason: 'merged into main' },
          ],
        })
  )
  const api: Partial<DaemonApi> = {
    machineCommand: vi.fn(async (_machine, request) => ({
      id: 'cmd_1',
      kind: request.kind,
      runId: null,
      pid: null,
      startTime: null,
      requestedBy: 'u',
      requestedAt: 1,
    })),
    runCleanup: vi.fn(async () => [
      {
        id: 'c1',
        kind: 'cleanup' as const,
        runId: 'run_1',
        pid: null,
        startTime: null,
        requestedBy: 'u',
        requestedAt: 1,
      },
    ]),
  }
  const confirm = vi.fn(async () => options.confirm ?? true)
  const run = (...args: string[]) =>
    commandFleet('/home/u', { log: (message) => logs.push(message) }, args, {
      client: { call } as unknown as DaemonClient,
      resolveApi: async () => api as DaemonApi,
      confirm,
      local: async () => ({ id: 'machine-self', label: 'worker-2' }),
    })
  return { logs, call, api, confirm, run }
}

describe('eight76 fleet stop', () => {
  it('asks, then has the local daemon recheck and stop', async () => {
    const { run, call, confirm, logs } = setup()
    expect(await run('stop', 'worker-2', '7:70')).toBe(0)
    expect(confirm).toHaveBeenCalledWith(
      'Stop pid 7 (start 70) on worker-2? The daemon rechecks the safe-to-stop rule first.'
    )
    expect(call).toHaveBeenCalledWith(
      'fleet.stop',
      expect.objectContaining({ pid: 7, startTime: '70' })
    )
    expect(logs[0]).toContain('process 7:70: stopped: x')
  })

  it('does nothing without confirmation', async () => {
    const { run, call } = setup({ confirm: false })
    expect(await run('stop', 'worker-2', '7:70')).toBe(1)
    expect(call).not.toHaveBeenCalled()
  })

  it('sends a stop for another machine through the server', async () => {
    const { run, api, confirm } = setup()
    expect(await run('stop', 'worker-1', '7:70', '--yes')).toBe(0)
    expect(confirm).not.toHaveBeenCalled()
    expect(api.machineCommand).toHaveBeenCalledWith('worker-1', {
      kind: 'stop',
      pid: 7,
      startTime: '70',
    })
  })

  it('rejects a target without a start time', async () => {
    const { run, logs } = setup()
    expect(await run('stop', 'worker-2', '7')).toBe(1)
    expect(logs[0]).toMatch(/^Usage/)
  })
})

describe('eight76 fleet cleanup', () => {
  it('runs a local pass and prints every proposal with its reason', async () => {
    const { run, call, logs } = setup()
    expect(await run('cleanup', '--run', 'run_1')).toBe(0)
    expect(call).toHaveBeenCalledWith('fleet.cleanup', { runId: 'run_1' })
    expect(logs[0]).toContain('branch /r old: merged into main')
  })

  it('requests a pass on another machine, or on every machine of a Run', async () => {
    const { run, api } = setup()
    expect(await run('cleanup', '--on', 'worker-1')).toBe(0)
    expect(api.machineCommand).toHaveBeenCalledWith('worker-1', {
      kind: 'cleanup',
      runId: null,
    })
    expect(await run('cleanup', '--run', 'run_1', '--all')).toBe(0)
    expect(api.runCleanup).toHaveBeenCalledWith('run_1')
    expect(await run('cleanup', '--all')).toBe(1)
  })

  it('formats an empty report', () => {
    expect(formatCleanupReport(report())).toBe(
      'Cleanup (manual)\nActions: none\nProposals: none\nKept: none\nDisk: 60% used of /home/u'
    )
  })
})

describe('eight76 fleet status', () => {
  const statusRun = (call: () => Promise<unknown>, ...args: string[]) => {
    const logs: string[] = []
    const code = commandFleet(
      '/home/u',
      { log: (message) => logs.push(message) },
      args,
      {
        client: { call } as unknown as DaemonClient,
        local: async () => ({ id: 'machine-self', label: 'worker-2' }),
      }
    )
    return { code, logs }
  }

  it("shows this machine's worker headroom", async () => {
    const { code, logs } = statusRun(
      async () => ({
        headroom: { workers: 2, maxWorkers: 4, availableMb: 5120 },
      }),
      'status',
      '--local'
    )
    expect(await code).toBe(0)
    expect(logs).toEqual(['worker-2: workers 2 of 4, 5120 MB available'])
  })

  it('says so when the machine has no worker limit', async () => {
    const { code, logs } = statusRun(
      async () => ({
        headroom: { workers: 0, maxWorkers: null, availableMb: 900 },
      }),
      'status',
      '--local'
    )
    expect(await code).toBe(0)
    expect(logs[0]).toBe('worker-2: workers 0 (no limit set), 900 MB available')
  })

  it('exits 1 when the daemon is not running', async () => {
    const { code, logs } = statusRun(
      async () => {
        throw new Error('ECONNREFUSED')
      },
      'status',
      '--local'
    )
    expect(await code).toBe(1)
    expect(logs).toEqual(['worker-2: daemon is not running'])
  })

  it('reads every machine and account from the server by default', async () => {
    const logs: string[] = []
    const call = vi.fn()
    const code = await commandFleet(
      '/home/u',
      { log: (message) => logs.push(message) },
      ['status'],
      {
        client: { call } as unknown as DaemonClient,
        local: async () => ({ id: 'machine-self', label: 'worker-2' }),
        readFleet: async () => ({
          object: 'fleet',
          machines: [],
          protectedRules: [],
          suspendedRoutes: [],
          accounts: [],
        }),
      }
    )
    expect(code).toBe(0)
    expect(call).toHaveBeenCalledTimes(1)
    expect(call).toHaveBeenCalledWith('sweep', {}, 2000)
    expect(logs.join('\n')).toContain('Machines: none enrolled')
  })

  it('says the server is unreachable, then falls back to this machine', async () => {
    const logs: string[] = []
    const code = await commandFleet(
      '/home/u',
      { log: (message) => logs.push(message) },
      ['status'],
      {
        client: {
          call: async () => ({
            headroom: { workers: 1, maxWorkers: 2, availableMb: 1000 },
          }),
        } as unknown as DaemonClient,
        local: async () => ({ id: 'machine-self', label: 'worker-2' }),
        readFleet: async () => null,
      }
    )
    expect(code).toBe(0)
    expect(logs[0]).toContain('server is unreachable')
    expect(logs[1]).toContain('worker-2: workers 1 of 2')
  })
})

describe('fleet board rows', () => {
  it('a board row shows the worker id and names its parent', () => {
    const text = formatExecutionBoard({
      machines: [
        {
          machineId: 'mch_1',
          label: 'main',
          online: true,
          requests: [
            {
              id: 'rdi_worker',
              key: 'agex_worker',
              state: 'blocked',
              reasonCode: 'ISSUE_CLAIMED',
              reasonDetail: 'Issue has a live claim',
              machineId: 'mch_1',
              orchestratorId: 'agex_parent',
              runId: 'run_1',
              issueId: 'iss_1',
              issueIdentifier: 'PROJ-265',
              harness: 'codex',
              model: 'gpt-6.2-sol',
              accountRef: null,
              memoryMb: 1500,
              ageSeconds: 25,
              expiresAt: null,
            },
          ],
        },
      ],
    })

    expect(text).toMatch(
      /blocked\s+PROJ-265\s+agex_worker 25s\s+\[codex gpt-6\.2-sol\]\s+parent agex_parent\s+ISSUE_CLAIMED/
    )
  })

  it('a nested orchestrator is listed under its parent', () => {
    const root: ExecutionBoardOrchestrator = {
      executionId: 'agex_parent',
      runId: 'run_1',
      issueId: 'iss_1',
      issueIdentifier: 'PROJ-265',
      harness: 'codex',
      title: null,
      runningWorkers: 0,
      ageSeconds: 30,
    }
    const text = formatExecutionBoard({
      machines: [
        {
          machineId: 'mch_1',
          label: 'main',
          online: true,
          requests: [],
          orchestrators: [
            root,
            {
              ...root,
              executionId: 'agex_child',
              parentExecutionId: 'agex_parent',
            },
          ],
        },
        {
          machineId: 'mch_2',
          label: 'remote',
          online: true,
          requests: [],
          orchestrators: [
            {
              ...root,
              executionId: 'agex_grandchild',
              parentExecutionId: 'agex_child',
            },
          ],
        },
      ],
    })

    expect(text.split('\n')).toEqual([
      'main (online): 0 running, 0 waiting, 1 orchestrator',
      expect.stringMatching(/^  orchestrator\s+PROJ-265\s+agex_parent /),
      expect.stringMatching(
        /^    orchestrator\s+PROJ-265\s+agex_child .*parent agex_parent$/
      ),
      expect.stringMatching(
        /^      orchestrator\s+PROJ-265\s+agex_grandchild .*on remote\s+parent agex_child$/
      ),
      'remote (online): 0 running, 0 waiting',
    ])
  })
})

describe('board refresh', () => {
  const run = async (call: () => Promise<unknown>, order: string[]) => {
    const logs: string[] = []
    const code = await commandFleet(
      '/home/u',
      { log: (message) => logs.push(message) },
      ['board', '--json'],
      {
        client: {
          call: async (method: string) => {
            order.push(method)
            return call()
          },
        } as unknown as DaemonClient,
        resolveApi: async () =>
          ({
            executionBoard: async () => {
              order.push('board')
              return { machines: [], claims: [] }
            },
          }) as unknown as DaemonApi,
        local: async () => ({ id: 'machine-self', label: 'worker-2' }),
      }
    )
    return { code, logs }
  }

  it('asks the daemon to sweep before reading the board', async () => {
    const order: string[] = []
    const { code, logs } = await run(async () => ({ swept: true }), order)
    expect(code).toBe(0)
    expect(order).toEqual(['sweep', 'board'])
    expect(logs).not.toContain('Local daemon not running; board may be stale.')
  })

  it('notes a stopped daemon and still prints the board', async () => {
    const order: string[] = []
    const { code, logs } = await run(async () => {
      throw new Error('ECONNREFUSED')
    }, order)
    expect(code).toBe(0)
    expect(logs[0]).toBe('Local daemon not running; board may be stale.')
    expect(order).toEqual(['sweep', 'board'])
  })
})
