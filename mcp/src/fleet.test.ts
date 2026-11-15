import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { machinesSummary, type FleetStatus, type Machine } from '@876/projects'
import { config, createClient } from './handlers.test-fixtures.js'
import { buildProjectsMcpServer } from './server.js'
import { fleetSummary, formatFleet } from './fleet.js'

afterEach(() => {
  vi.restoreAllMocks()
})

const machine = (
  id: string,
  label: string,
  free: number,
  total: number,
  draining = false
): Machine => ({
  object: 'machine',
  id,
  label,
  role: draining ? 'agents' : 'interactive',
  online: true,
  draining,
  sampledAt: 1000,
  lastHeartbeatAt: 1000,
  learnedLimits: [],
  agents: [],
  stopCandidates: [],
  cleanup: null,
  snapshot: {
    sampledAt: 1000,
    cpuUtilization: 0.1,
    availableMemoryBytes: free * 1024 ** 3,
    freeMemoryBytes: free * 1024 ** 3,
    totalMemoryBytes: total * 1024 ** 3,
    loadAverage: [0, 0, 0],
    swapTotalBytes: 0,
    swapFreeBytes: 0,
    memoryPressure: 0,
    cpuPressure: 0,
    diskTotalBytes: null,
    diskFreeBytes: null,
    queuedCount: 0,
    processIds: [],
  },
})
const fixture: FleetStatus = {
  object: 'fleet',
  machines: [
    machine('main', 'hz-main', 2.1, 7.6),
    machine('agents', 'hz-agents', 2.9, 3.7, true),
  ],
  protectedRules: ['sshd', 'opencode serve'],
  suspendedRoutes: [],
  accounts: [],
}
const expected =
  'hz-main (interactive, online): 2.1/7.6 GB free, pressure low; limits unknown\nhz-agents (agents, online): 2.9/3.7 GB free, draining; limits unknown\nNever stopped: sshd, opencode serve.\nAccounts: none.\nSuspended routes: none.'

describe('fleet status', () => {
  it('formats account sections with machines, tightest window, stale flag, inferred reset availability, and signed-out routes', () => {
    const now = Math.floor(Date.parse('2026-11-15T12:00:00Z') / 1000)
    const agyWindow = {
      harnessKey: 'agy',
      accountRef: 'ref_agy2',
      bucket: 'claude',
      windowKind: 'weekly',
      windowMinutes: 10080,
      scope: 'account',
      rawId: null,
      scopeModel: null,
      unit: 'percent',
      used: null,
      limit: null,
      usedPercent: null,
      state: 'exhausted' as const,
      provenance: 'error' as const,
      confidence: 'medium' as const,
      resetsAt: now - 600,
      resetsIn: null,
      observedAt: now - 2400,
      observedOnMachineId: 'main',
    }
    const claudeWindow = {
      harnessKey: 'claude',
      accountRef: 'ref_claude2',
      bucket: 'claude',
      windowKind: 'five_hour',
      windowMinutes: 300,
      scope: 'account',
      rawId: null,
      scopeModel: null,
      unit: 'percent',
      used: 41,
      limit: 100,
      usedPercent: 41,
      state: 'available' as const,
      provenance: 'reported' as const,
      confidence: 'high' as const,
      resetsAt: now + 3000,
      resetsIn: 3000,
      observedAt: now - 300,
      observedOnMachineId: 'agents',
    }
    const codexFiveHour = {
      harnessKey: 'codex',
      accountRef: 'ref_codex',
      bucket: 'codex',
      windowKind: 'five_hour',
      windowMinutes: 300,
      scope: 'model',
      rawId: null,
      scopeModel: 'gpt-5-codex',
      unit: 'percent',
      used: 100,
      limit: 100,
      usedPercent: 100,
      state: 'exhausted' as const,
      provenance: 'reported' as const,
      confidence: 'high' as const,
      resetsAt: now + 8100,
      resetsIn: 8100,
      observedAt: now - 120,
      observedOnMachineId: 'agents',
    }
    const codexWeekly = {
      harnessKey: 'codex',
      accountRef: 'ref_codex',
      bucket: 'codex',
      windowKind: 'weekly',
      windowMinutes: 10080,
      scope: 'account',
      rawId: null,
      scopeModel: null,
      unit: 'percent',
      used: 62,
      limit: 100,
      usedPercent: 62,
      state: 'available' as const,
      provenance: 'reported' as const,
      confidence: 'high' as const,
      resetsAt: now + 76 * 3600,
      resetsIn: 76 * 3600,
      observedAt: now - 120,
      observedOnMachineId: 'agents',
    }
    const openRouterWindow = {
      harnessKey: 'openrouter',
      accountRef: 'ref_or1',
      bucket: 'openrouter',
      windowKind: 'balance',
      windowMinutes: null,
      scope: 'account',
      rawId: null,
      scopeModel: null,
      unit: 'usd',
      used: 12.5,
      limit: 50,
      usedPercent: 25,
      state: 'available' as const,
      provenance: 'reader' as const,
      confidence: 'high' as const,
      resetsAt: null,
      resetsIn: null,
      observedAt: now - 2400,
      observedOnMachineId: 'main',
    }
    const accounts: FleetStatus['accounts'] = [
      {
        accountRef: 'ref_agy2',
        label: 'agy2',
        providerKey: 'google',
        kind: 'subscription',
        status: 'active',
        machines: ['main'],
        tightestWindow: agyWindow,
        suspendedModels: [],
        stale: true,
        nextAvailableAt: null,
        windows: [agyWindow],
      },
      {
        accountRef: 'ref_claude2',
        label: 'claude2',
        providerKey: 'anthropic',
        kind: 'subscription',
        status: 'suspended',
        machines: ['agents'],
        tightestWindow: claudeWindow,
        suspendedModels: ['claude-opus-4-1'],
        stale: false,
        nextAvailableAt: null,
        windows: [claudeWindow],
      },
      {
        accountRef: 'ref_codex',
        label: 'codex-work',
        providerKey: 'openai',
        kind: 'subscription',
        status: 'exhausted',
        machines: ['agents'],
        tightestWindow: codexFiveHour,
        suspendedModels: [],
        stale: false,
        nextAvailableAt: now + 8100,
        windows: [codexFiveHour, codexWeekly],
      },
      {
        accountRef: 'ref_or1',
        label: 'OpenRouter Team',
        providerKey: 'openrouter',
        kind: 'api',
        status: 'active',
        machines: ['main', 'agents'],
        tightestWindow: openRouterWindow,
        suspendedModels: [],
        stale: true,
        nextAvailableAt: null,
        windows: [openRouterWindow],
      },
    ]
    const text = formatFleet(
      {
        ...fixture,
        accounts,
        suspendedRoutes: [
          {
            harnessKey: 'claude',
            accountRef: 'ref_claude2',
            bucket: null,
            model: null,
            reason: 'auth',
            status: 'suspended',
            resetAt: null,
          } as FleetStatus['suspendedRoutes'][number],
          {
            harnessKey: 'opencode',
            accountRef: null,
            bucket: null,
            model: 'gpt-5',
            reason: 'auth',
            status: 'suspended',
            resetAt: null,
          } as FleetStatus['suspendedRoutes'][number],
        ],
      },
      false,
      now
    )
    expect(text).toBe(
      [
        'hz-main (interactive, online): 2.1/7.6 GB free, pressure low; limits unknown',
        'hz-agents (agents, online): 2.9/3.7 GB free, draining; limits unknown',
        'Never stopped: sshd, opencode serve.',
        'Accounts:',
        '  agy2 (google, subscription, active, stale): machines=hz-main; tightest=weekly (usage unknown, reset passed); suspendedModels=none; nextAvailable=now',
        '    agy/claude (weekly): presumed-available, usage unknown, reset=2026-11-15T11:50:00.000Z (passed), provenance=inferred, confidence=medium, age=40m',
        '  claude2 (anthropic, subscription, suspended): machines=hz-agents; tightest=five_hour (41% used, resets in 50m); suspendedModels=claude-opus-4-1; nextAvailable=signed out',
        '    claude/claude (five_hour): available, 41% used, reset=2026-11-15T12:50:00.000Z (in 50m), provenance=reported, confidence=high, age=5m',
        '  codex-work (openai, subscription, exhausted): machines=hz-agents; tightest=five_hour (100% used, resets in 2h15m); suspendedModels=none; nextAvailable=at 14:15Z (in 2h15m)',
        '    codex/codex (five_hour) [model:gpt-5-codex]: exhausted, 100% used, reset=2026-11-15T14:15:00.000Z (in 2h15m), provenance=reported, confidence=high, age=2m',
        '    codex/codex (weekly): available, 62% used, reset=2026-11-18T16:00:00.000Z (in 3d4h), provenance=reported, confidence=high, age=2m',
        '  OpenRouter Team (openrouter, api, active, stale): machines=hz-main, hz-agents; tightest=balance (12.5/50 usd (25%)); suspendedModels=none; nextAvailable=unverified',
        '    openrouter/openrouter (balance~): unknown, 12.5/50 usd (25%), reset=unknown, provenance=reader, confidence=high, age=40m',
        'Suspended routes: claude/claude2 (auth); opencode/gpt-5 (auth)',
      ].join('\n')
    )
  })

  it('formats a two-machine fixture compactly and supplies the shared summary', () => {
    expect(formatFleet(fixture)).toBe(expected)
    expect(machinesSummary(fixture)).toBe(
      'Machines: hz-main 2.1/7.6 GB free, pressure low; hz-agents 2.9/3.7 GB free, draining'
    )
  })
  it('lists managed and observed agents under their machine', () => {
    const withAgents: FleetStatus = {
      ...fixture,
      machines: [
        {
          ...fixture.machines[1]!,
          agents: [
            {
              provenance: 'managed',
              harness: 'claude',
              accountRef: 'ref_claude2',
              accountLabel: '~/.claude-account2',
              model: 'claude-sonnet-5-5',
              runId: 'run_1',
              executionId: 'exe_1',
              pid: 4242,
              state: 'running',
              linked: true,
              protected: false,
              startedAt: 1000,
              cwd: null,
            },
            {
              provenance: 'observed',
              harness: 'opencode',
              accountRef: null,
              accountLabel: null,
              model: null,
              runId: null,
              executionId: null,
              pid: 99,
              state: 'unlinked',
              linked: false,
              protected: true,
              startedAt: null,
              cwd: '/root',
            },
          ],
        },
      ],
    }
    expect(formatFleet(withAgents, false, 1000 + 7200)).toBe(
      [
        'hz-agents (agents, online): 2.9/3.7 GB free, draining; limits unknown',
        '  claude · ~/.claude-account2 · claude-sonnet-5-5 · run run_1 · running · managed · 2h · pid 4242',
        '  opencode · unknown account · unknown model · no run · unlinked · observed · age unknown · protected · pid 99',
        'Never stopped: sshd, opencode serve.',
        'Accounts: none.',
        'Suspended routes: none.',
      ].join('\n')
    )
  })
  it('lists stop candidates with their reason and the last cleanup pass', () => {
    const withCandidates: FleetStatus = {
      ...fixture,
      machines: [
        {
          ...fixture.machines[1]!,
          stopCandidates: [
            {
              pid: 77,
              startTime: '123456',
              harness: 'claude',
              cwd: '/work/tree',
              executionId: 'exe_9',
              reason: 'its session exe_9 ended 25 min ago; idle for 12 min',
            },
          ],
          cleanup: {
            trigger: 'hourly',
            finishedAt: 1_800_000_000,
            actions: 2,
            proposals: 3,
            diskUsedPercent: 81.5,
            diskAlert: false,
          },
        },
      ],
    }
    expect(formatFleet(withCandidates, false, 1000)).toBe(
      [
        'hz-agents (agents, online): 2.9/3.7 GB free, draining; limits unknown',
        '  stop candidate 77:123456 claude in /work/tree: its session exe_9 ended 25 min ago; idle for 12 min (eight76 fleet stop hz-agents 77:123456)',
        '  cleanup hourly 2027-01-15T08:00:00.000Z: 2 actions, 3 proposals; disk 81.5% used',
        'Never stopped: sshd, opencode serve.',
        'Accounts: none.',
        'Suspended routes: none.',
      ].join('\n')
    )
  })
  it('renders learnedLimits and held operation locks (scope, holder, machineId, fencingToken, expiresAt/remaining) per machine', () => {
    const withLocks: FleetStatus = {
      object: 'fleet',
      machines: [
        {
          object: 'machine',
          id: 'mach_main',
          label: 'hz-main',
          role: 'agents',
          online: true,
          draining: false,
          sampledAt: 1000,
          lastHeartbeatAt: 1000,
          snapshot: {
            sampledAt: 1000,
            cpuUtilization: 0.4,
            freeMemoryBytes: 8 * 1024 ** 3,
            availableMemoryBytes: 12 * 1024 ** 3,
            totalMemoryBytes: 32 * 1024 ** 3,
            loadAverage: [1, 1, 1],
            swapTotalBytes: 0,
            swapFreeBytes: 0,
            cpuPressure: 0.5,
            memoryPressure: 1,
            diskTotalBytes: 100 * 1024 ** 3,
            diskFreeBytes: 60 * 1024 ** 3,
            processIds: [],
            queuedCount: 1,
            heavy: {
              entries: [
                {
                  key: 'test:apps-api',
                  class: 'test',
                  provenance: 'guarded',
                  who: 'worker (agex_1 / imprun_1)',
                  startedAt: 970,
                  rssMb: 2048,
                  peakMb: 2560,
                  pidStart: '1234:56789',
                },
              ],
              waiters: [
                {
                  key: 'build:web',
                  class: 'build',
                  position: 1,
                  who: 'worker (agex_2 / imprun_1)',
                  waitedMs: 12_000,
                  behindKey: 'test:apps-api',
                },
              ],
              learnedLimits: [
                'vitest:cli needs 6.2 GB; this machine has 5.0 GB',
              ],
              memAvailableMb: 12288,
              availableMemoryBytes: 12 * 1024 ** 3,
              memoryPressure: 1,
            },
          },
          learnedLimits: ['vitest:cli needs 6.2 GB; this machine has 5.0 GB'],
          agents: [],
          stopCandidates: [],
          cleanup: null,
          locks: [
            {
              object: 'operation-lock',
              scope: 'deploy:prod',
              holderExecutionId: 'agex_1',
              machineId: 'mach_main',
              fencingToken: '42',
              expiresAt: 1090,
            },
          ],
        },
      ],
      protectedRules: [],
      suspendedRoutes: [],
      accounts: [],
    }
    const text = formatFleet(withLocks, false, 1000)
    expect(text).toContain(
      'limits vitest:cli needs 6.2 GB; this machine has 5.0 GB'
    )
    expect(text).toContain('heavy: 1 running, 1 waiting')
    expect(text).toContain(
      'heavy waiting #1 build:web · build · worker (agex_2 / imprun_1) · behind test:apps-api · waited 12s'
    )
    expect(text).toContain(
      '  lock deploy:prod holder=agex_1 machine=mach_main fence=42 (90s remaining, expiresAt 1090)'
    )
  })

  it('replaces the route health tool and requests machine details on demand', async () => {
    const { client: operator } = createClient()
    const retrieve = vi
      .spyOn(operator.delivery.fleet, 'retrieve')
      .mockResolvedValue({ data: fixture, error: null })
    const server = buildProjectsMcpServer(config, operator)
    const [a, b] = InMemoryTransport.createLinkedPair()
    await server.connect(b)
    const client = new Client({ name: 'fleet-test', version: '1.0.0' })
    await client.connect(a)
    try {
      const tools = await client.listTools()
      expect(tools.tools.map((tool) => tool.name)).toContain('fleet_status')
      expect(tools.tools.map((tool) => tool.name)).not.toContain(
        'route_health_list'
      )
      const result = await client.callTool({
        name: 'fleet_status',
        arguments: {},
      })
      expect(result.content[0]).toEqual(
        expect.objectContaining({ type: 'text', text: expected })
      )
      await client.callTool({
        name: 'fleet_status',
        arguments: { machine: 'main' },
      })
      expect(retrieve).toHaveBeenLastCalledWith(config.organizationId, {
        machine: 'main',
      })
      expect(await fleetSummary(operator, config.organizationId)).toBe(
        machinesSummary(fixture)
      )
    } finally {
      await client.close()
      await server.close()
    }
  }, 20_000)
  it('reports an unavailable fleet without blocking session work', async () => {
    const { client } = createClient()
    vi.spyOn(client.delivery.fleet, 'retrieve').mockResolvedValue({
      data: null,
      error: { code: 'network/offline', message: 'unreachable' },
    })
    expect(await fleetSummary(client, config.organizationId)).toBe(
      'Machines: unavailable'
    )
  })
  it('renders and returns the heavy block in formatFleet, machinesSummary, and fleet_status', async () => {
    const baseMachine = machine('main', 'hz-main', 2.4, 7.6)
    const heavySnapshot = {
      ...baseMachine.snapshot!,
      heavy: {
        entries: [
          {
            key: 'tsc:apps-api',
            class: 'check' as const,
            provenance: 'guarded' as const,
            who: 'orchestrator (exe_1 / run_1)',
            startedAt: 820,
            rssMb: 2969.6,
            peakMb: 3174.4,
            pidStart: '41822:987654',
          },
          {
            key: 'observed:cargo:build',
            class: 'observed' as const,
            provenance: 'observed' as const,
            who: 'unattributed',
            startedAt: 970,
            rssMb: 1536,
            peakMb: 1536,
            pidStart: '50100:112233',
          },
        ],
        waiters: [
          {
            key: 'vitest:cli',
            class: 'test' as const,
            position: 1,
            who: 'worker (exe_2 / run_1)',
            waitedMs: 15000,
            behindKey: 'tsc:apps-api',
          },
        ],
        memAvailableMb: 2457.6,
        availableMemoryBytes: 2.4 * 1024 ** 3,
        memoryPressure: 4.5,
      },
    }
    const idleMachine = machine('agents', 'foxy-boxy', 2.9, 3.7)
    const idleWithHeavy: Machine = {
      ...idleMachine,
      snapshot: {
        ...idleMachine.snapshot!,
        heavy: {
          entries: [],
          waiters: [],
          memAvailableMb: 2969.6,
          availableMemoryBytes: 2.9 * 1024 ** 3,
          memoryPressure: 0,
        },
      },
    }
    const heavyFleet: FleetStatus = {
      object: 'fleet',
      machines: [
        { ...baseMachine, snapshot: heavySnapshot },
        idleWithHeavy,
      ],
      protectedRules: ['sshd', 'opencode serve'],
      suspendedRoutes: [],
      accounts: [],
    }
    expect(machinesSummary(heavyFleet)).toBe(
      'Machines: hz-main 2.4/7.6 GB free, pressure low, heavy 2 running, 1 waiting; foxy-boxy 2.9/3.7 GB free, pressure low'
    )
    const expectedHeavyText = [
      'hz-main (interactive, online): 2.4/7.6 GB free, pressure low, heavy 2 running, 1 waiting; limits unknown',
      '  heavy: 2 running, 1 waiting (2.4 GB avail, PSI 4.5%)',
      '  heavy running tsc:apps-api · check · guarded · orchestrator (exe_1 / run_1) · 2.9 GB (peak 3.1 GB) · 3m · pid 41822:987654',
      '  heavy running observed:cargo:build · observed · observed · unattributed · 1.5 GB (peak 1.5 GB) · 30s · pid 50100:112233',
      '  heavy waiting #1 vitest:cli · test · worker (exe_2 / run_1) · behind tsc:apps-api · waited 15s',
      'foxy-boxy (interactive, online): 2.9/3.7 GB free, pressure low; limits unknown',
      '  heavy: idle (2.9 GB avail, PSI 0%)',
      'Never stopped: sshd, opencode serve.',
      'Accounts: none.',
      'Suspended routes: none.',
    ].join('\n')
    expect(formatFleet(heavyFleet, false, 1000)).toBe(expectedHeavyText)

    vi.spyOn(Date, 'now').mockReturnValue(1_000_000)
    const { client: operator } = createClient()
    vi.spyOn(operator.delivery.fleet, 'retrieve').mockResolvedValue({
      data: heavyFleet,
      error: null,
    })
    const server = buildProjectsMcpServer(config, operator)
    const [a, b] = InMemoryTransport.createLinkedPair()
    await server.connect(b)
    const client = new Client({ name: 'fleet-heavy-test', version: '1.0.0' })
    await client.connect(a)
    try {
      const result = await client.callTool({
        name: 'fleet_status',
        arguments: {},
      })
      expect(result.structuredContent).toEqual(heavyFleet)
      expect(result.content[0]).toEqual(
        expect.objectContaining({
          type: 'text',
          text: expectedHeavyText,
        })
      )
    } finally {
      await client.close()
      await server.close()
    }
  }, 20_000)

  it('formats T3 environment, linked environments, and T3 thread refs when present', () => {
    const text = formatFleet(
      {
        object: 'fleet',
        machines: [
          {
            object: 'machine',
            id: 'mach_t3',
            label: 't3-host',
            role: 'interactive',
            online: true,
            draining: false,
            sampledAt: 1000,
            lastHeartbeatAt: 1000,
            snapshot: null,
            t3EnvironmentId: 'env_main',
            t3Version: '0.12.0',
            t3LinkedEnvironments: [
              {
                id: 'env_peer',
                label: 'Build Box',
                url: 'https://peer.example',
                status: 'online',
              },
            ],
            learnedLimits: [],
            agents: [
              {
                provenance: 'reported',
                harness: 'codex',
                accountRef: null,
                accountLabel: 'work',
                model: 'gpt-5',
                runId: 'run_1',
                executionId: 'exe_1',
                pid: 777,
                state: 'running',
                linked: true,
                protected: false,
                startedAt: 970,
                cwd: '/repo',
                t3Thread: true,
                threadRef: 'thr_abc',
                runRef: 'turn_1',
              },
            ],
            stopCandidates: [],
            cleanup: null,
          },
        ],
        protectedRules: [],
        suspendedRoutes: [],
        accounts: [],
      },
      false,
      1000
    )
    expect(text).toContain(
      't3-host (interactive, online): capacity unknown, pressure unknown; limits unknown; t3 env env_main · v0.12.0 · linked Build Box (env_peer) [online https://peer.example]'
    )
    expect(text).toContain(
      '  codex · work · gpt-5 · run run_1 · running · reported · 1m · pid 777 · t3-thread · thread:thr_abc'
    )

    const detailed = formatFleet(
      {
        object: 'fleet',
        machines: [
          {
            object: 'machine',
            id: 'mach_t3',
            label: 't3-host',
            role: 'interactive',
            online: true,
            draining: false,
            sampledAt: 1000,
            lastHeartbeatAt: 1000,
            snapshot: null,
            t3EnvironmentId: 'env_main',
            t3Version: '0.12.0',
            learnedLimits: [],
            agents: [],
            stopCandidates: [],
            cleanup: null,
          },
        ],
        protectedRules: [],
        suspendedRoutes: [],
        accounts: [],
      },
      true,
      1000
    )
    expect(detailed).toContain('"t3EnvironmentId":"env_main"')
    expect(detailed).toContain('"t3Version":"0.12.0"')
  })
})
