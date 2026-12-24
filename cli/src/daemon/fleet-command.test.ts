import { describe, expect, it, vi } from 'vitest'

import type {
  CleanupReport,
  ExecutionBoardOrchestrator,
  FleetStatus,
} from '@876/projects'
import type { DaemonClient } from '@876/projects/agent-daemon'

import type { DaemonApi } from './api.js'
import {
  commandFleet,
  formatCleanupReport,
  formatExecutionBoard,
  formatServerFleet,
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
    retireMachine: vi.fn(async () => true),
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

describe('eight76 fleet retire', () => {
  it('retires the requested machine through Projects', async () => {
    const { run, api, logs } = setup()
    expect(await run('retire', 'worker-1')).toBe(0)
    expect(api.retireMachine).toHaveBeenCalledWith('worker-1')
    expect(logs).toContain('worker-1: retired.')
  })

  it('rejects invalid arguments', async () => {
    const { run, api } = setup()
    expect(await run('retire')).toBe(1)
    expect(await run('retire', 'worker-1', '--off')).toBe(1)
    expect(api.retireMachine).not.toHaveBeenCalled()
  })
})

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
    expect(logs).toEqual([
      'worker-2: workers 2 of 4, 5120 MB available (local daemon sample, time unknown)',
    ])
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
    expect(logs[0]).toBe(
      'worker-2: workers 0 (no limit set), 900 MB available (local daemon sample, time unknown)'
    )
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

  it('shows Rex workers in the full execution board output', () => {
    const text = formatExecutionBoard({
      machines: [
        {
          machineId: 'machine_1',
          label: 'worker-1',
          online: true,
          requests: [
            {
              id: 'rdi_rex',
              key: 'agex_rex',
              state: 'running',
              reasonCode: null,
              reasonDetail: null,
              machineId: 'machine_1',
              orchestratorId: 'orch_1',
              runId: 'run_1',
              issueId: 'iss_1',
              issueIdentifier: 'PROJ-1',
              memoryMb: 1500,
              accountRef: null,
              expiresAt: null,
              executionId: 'agex_rex',
              harness: 'codex',
              model: 'gpt-6.2-sol',
              runtime: 'rex',
              blockRef: 'block:abcd-1234',
              ageSeconds: 125,
            },
          ],
        },
      ],
    })
    expect(text).toMatch(
      /running\s+PROJ-1\s+agex_rex 2m\s+\[codex gpt-6\.2-sol\]\s+rex\s+block:abcd-1234\s+1500 MB/
    )
  })

  it('separates offline host placement, account access, and collector leases from observed quota', () => {
    const now = 1_800_000_000
    const fleet: FleetStatus = {
      object: 'fleet',
      protectedRules: [],
      suspendedRoutes: [],
      machines: [
        {
          object: 'machine',
          id: 'm1',
          label: 'build-host',
          role: 'agents',
          online: false,
          draining: false,
          sampledAt: now - 1200,
          lastHeartbeatAt: now - 1200,
          snapshot: null,
          learnedLimits: [],
          agents: [],
          stopCandidates: [],
          cleanup: null,
        },
      ],
      accounts: [
        {
          accountRef: 'opaque',
          providerKey: 'anthropic',
          label: 'Work',
          kind: 'subscription',
          planLabel: 'Team',
          status: 'disabled',
          machines: ['m1'],
          nextAvailableAt: null,
          windows: [],
          stale: true,
          tightestWindow: null,
          suspendedModels: [],
          collector: { machineId: 'm1', expiresAt: now + 60 },
          installs: [
            {
              machineId: 'm1',
              harnessKey: 'claude',
              configLocation: '/private/path',
            },
          ],
        },
      ],
    }
    const output = formatServerFleet(fleet, now)
    expect(output).toContain('Work (anthropic) · Team · paused')
    expect(output).toContain('machines: build-host (offline)')
    expect(output).toContain('collector lease: build-host (offline)')
    expect(output).toContain('Quota readings unavailable.')
    expect(output).not.toContain('/private/path')
    expect(formatServerFleet(fleet, now + 61)).toContain(
      'no active collector lease'
    )
  })

  it('lists one row per provider account with the installs not linked to it, once', () => {
    const now = 1_800_000_000
    const machine = (id: string, label: string) => ({
      object: 'machine' as const,
      id,
      label,
      role: 'agents' as const,
      online: true,
      draining: false,
      sampledAt: now,
      lastHeartbeatAt: now,
      snapshot: null,
      learnedLimits: [],
      agents: [],
      stopCandidates: [],
      cleanup: null,
    })
    const account = (over: Partial<FleetStatus['accounts'][number]>) => ({
      accountRef: 'ref',
      providerKey: 'anthropic',
      label: 'claude4',
      kind: 'subscription' as const,
      status: 'active' as const,
      machines: [],
      nextAvailableAt: null,
      windows: [],
      stale: true,
      tightestWindow: null,
      suspendedModels: [],
      collector: null,
      ...over,
    })
    const reading = {
      object: 'usage_limit' as const,
      harnessKey: 'claude',
      accountRef: 'ref_ph',
      bucket: 'claude',
      windowKind: 'five_hour',
      windowMinutes: 300,
      scopeModel: null,
      state: 'available',
      usedPercent: 10,
      resetsAt: now + 3600,
      observedAt: now - 30,
      provenance: 'reported',
      confidence: 'high',
    } as unknown as FleetStatus['accounts'][number]['windows'][number]
    const fleet = {
      object: 'fleet',
      protectedRules: [],
      suspendedRoutes: [],
      machines: [machine('m_hz', 'hz-main'), machine('m_ph', 'powerhouse')],
      accounts: [
        account({ accountRef: 'ref_hz', machines: ['m_hz'] }),
        account({
          accountRef: 'ref_ph',
          planLabel: 'Claude Pro',
          machines: ['m_ph'],
          windows: [reading],
          collector: { machineId: 'm_ph', expiresAt: now + 60 },
        }),
        account({
          accountRef: 'ref_codex',
          providerKey: 'openai',
          label: 'codex',
          planLabel: 'ChatGPT Plus',
          machines: ['m_ph'],
        }),
        account({
          accountRef: 'ref_codex_old',
          providerKey: 'codex',
          label: 'codex',
          machines: [],
        }),
      ],
    } as unknown as FleetStatus
    const rows = formatServerFleet(fleet, now)
      .split('\n')
      .filter((line) => line.startsWith('  ') && line.includes(' · machines: '))
    expect(rows).toHaveLength(2)
    expect(rows[0]).toContain('claude4 (anthropic) · Claude Pro')
    expect(rows[0]).toContain(
      'machines: powerhouse (online) · collector lease: powerhouse (online)'
    )
    expect(rows[0]).toContain(
      'install not linked to this account: hz-main (online)'
    )
    expect(rows[1]).toContain('codex (openai) · ChatGPT Plus')
    expect(rows[1]).toContain(
      'install not linked to this account: no machine reported'
    )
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

  it('prints installed tools per machine in text and includes them in --json', async () => {
    const installedTools = [
      {
        harnessKey: 'claude-code',
        binary: 'claude',
        path: '/usr/local/bin/claude',
        version: '2.1.337',
      },
      {
        harnessKey: 'codex-cli',
        binary: 'codex',
        path: '/usr/local/bin/codex',
        version: '0.169.0',
      },
      {
        harnessKey: 'antigravity',
        binary: 'agy',
        path: '/usr/local/bin/agy',
        version: null,
      },
    ]
    const fleet = {
      object: 'fleet' as const,
      machines: [
        {
          object: 'machine' as const,
          id: 'mach_1',
          label: 'hz-main',
          role: 'agents',
          online: true,
          draining: false,
          sampledAt: 1000,
          lastHeartbeatAt: 1000,
          snapshot: null,
          facts: {
            os: 'linux',
            arch: 'x64',
            kernel: '6.8.0',
            cpuModel: 'AMD',
            cpuCount: 4,
            totalMemoryBytes: 8_000_000_000,
            diskTotalBytes: 100_000_000_000,
            diskFreeBytes: 50_000_000_000,
            osFingerprint: 'a'.repeat(64),
            installedTools,
          },
          learnedLimits: [],
          agents: [],
          stopCandidates: [],
          cleanup: null,
        },
        {
          object: 'machine' as const,
          id: 'mach_2',
          label: 'foxy-boxy',
          role: 'agents',
          online: true,
          draining: false,
          sampledAt: 1000,
          lastHeartbeatAt: 1000,
          snapshot: null,
          facts: null,
          learnedLimits: [],
          agents: [],
          stopCandidates: [],
          cleanup: null,
        },
      ],
      protectedRules: [],
      suspendedRoutes: [],
      accounts: [],
    }

    const textLogs: string[] = []
    const textCode = await commandFleet(
      '/home/u',
      { log: (message) => textLogs.push(message) },
      ['status'],
      {
        client: { call: vi.fn() } as unknown as DaemonClient,
        local: async () => ({ id: 'mach_1', label: 'hz-main' }),
        readFleet: async () => fleet,
      }
    )
    expect(textCode).toBe(0)
    expect(textLogs.join('\n')).toContain(
      '  hz-main tools: claude 2.1.337, codex 0.169.0, agy'
    )
    expect(textLogs.join('\n')).not.toContain('foxy-boxy tools:')

    const jsonLogs: string[] = []
    const jsonCode = await commandFleet(
      '/home/u',
      { log: (message) => jsonLogs.push(message) },
      ['status', '--json'],
      {
        client: { call: vi.fn() } as unknown as DaemonClient,
        local: async () => ({ id: 'mach_1', label: 'hz-main' }),
        readFleet: async () => fleet,
      }
    )
    expect(jsonCode).toBe(0)
    const parsed = JSON.parse(jsonLogs[0]!)
    expect(parsed.fleet.machines[0].facts.installedTools).toEqual(
      installedTools
    )
  })

  it('shows the catalogue plan name on fleet status account lines', () => {
    const text = formatServerFleet({
      object: 'fleet',
      machines: [],
      protectedRules: [],
      suspendedRoutes: [],
      accounts: [
        {
          accountRef: 'ref_claude',
          label: 'claude',
          providerKey: 'anthropic',
          kind: 'subscription',
          planLabel: 'pro',
          plan: {
            id: 'aipl_claude_pro',
            key: 'claude-pro',
            name: 'Claude Pro',
            prices: [{ amount: '20', currency: 'USD', period: 'month' }],
            buckets: [
              { key: 'five_hour', windowMinutes: 300, notes: '5-hour window' },
            ],
          },
          status: 'active',
          machines: ['mach_1'],
          installs: [
            {
              machineId: 'mach_1',
              harnessKey: 'claude',
              configLocation: '~/.claude',
            },
          ],
          tightestWindow: null,
          suspendedModels: [],
          stale: false,
          nextAvailableAt: null,
          windows: [],
        },
        {
          accountRef: 'ref_agy_free',
          label: 'agy',
          providerKey: 'google',
          kind: 'subscription',
          planLabel: 'free',
          plan: null,
          status: 'active',
          machines: ['mach_1'],
          installs: [
            {
              machineId: 'mach_1',
              harnessKey: 'agy',
              configLocation: '~/.gemini',
            },
          ],
          tightestWindow: null,
          suspendedModels: [],
          stale: false,
          nextAvailableAt: null,
          windows: [],
        },
      ],
    })
    expect(text).toContain('Claude (claude) · Claude Pro · no reading')
    expect(text).toContain('Antigravity free (agy) · no reading')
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
  const run = async (
    call: () => Promise<unknown>,
    order: string[],
    args: string[] = ['board']
  ) => {
    const logs: string[] = []
    const errors: string[] = []
    const code = await commandFleet(
      '/home/u',
      {
        log: (message) => logs.push(message),
        error: (message) => errors.push(message),
      },
      args,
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
    return { code, logs, errors }
  }

  it('asks the daemon to sweep before reading the board', async () => {
    const order: string[] = []
    const { code, logs, errors } = await run(
      async () => ({ swept: true }),
      order,
      ['board', '--json']
    )
    expect(code).toBe(0)
    expect(order).toEqual(['sweep', 'board'])
    expect(logs).not.toContain('Local daemon not running; board may be stale.')
    expect(errors).toEqual([])
  })

  it('notes a stopped daemon and still prints the board', async () => {
    const order: string[] = []
    const { code, logs } = await run(async () => {
      throw new Error('ECONNREFUSED')
    }, order)
    expect(code).toBe(0)
    expect(logs[0]).toBe('Local daemon not running; board may be stale.')
    expect(order).toEqual(['sweep', 'board'])

    // In --json mode, the note goes to stderr so stdout remains valid JSON.
    const jsonOrder: string[] = []
    const json = await run(
      async () => {
        throw new Error('ECONNREFUSED')
      },
      jsonOrder,
      ['board', '--json']
    )
    expect(json.code).toBe(0)
    expect(JSON.parse(json.logs.join('\n'))).toEqual({
      machines: [],
      claims: [],
    })
    expect(json.errors).toEqual([
      'Local daemon not running; board may be stale.',
    ])
    expect(jsonOrder).toEqual(['sweep', 'board'])
  })
})
