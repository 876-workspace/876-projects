import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { describe, expect, it, vi } from 'vitest'
import { machinesSummary, type FleetStatus, type Machine } from '@876/projects'
import { config, createClient } from './handlers.test-fixtures.js'
import { buildProjectsMcpServer } from './server.js'
import { fleetSummary, formatFleet } from './fleet.js'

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
  suspendedRoutes: [],
  accounts: [],
}
const expected =
  'hz-main (interactive, online): 2.1/7.6 GB free, pressure low; limits unknown\nhz-agents (agents, online): 2.9/3.7 GB free, draining; limits unknown\nAccounts: none.\nSuspended routes: none.'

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
        'Accounts: none.',
        'Suspended routes: none.',
      ].join('\n')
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
})
