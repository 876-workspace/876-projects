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
}
const expected =
  'hz-main (interactive, online): 2.1/7.6 GB free, pressure low; limits unknown\nhz-agents (agents, online): 2.9/3.7 GB free, draining; limits unknown\nSuspended routes: none.'

describe('fleet status', () => {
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
              account: '~/.claude-account2',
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
              account: null,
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

  it('formats T3 environment, linked environments, and T3 thread refs when present', () => {
    const text = formatFleet(
      {
        object: 'fleet.status',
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
                account: 'work',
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
          },
        ],
        suspendedRoutes: [],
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
        object: 'fleet.status',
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
          },
        ],
        suspendedRoutes: [],
      },
      true,
      1000
    )
    expect(detailed).toContain('"t3EnvironmentId":"env_main"')
    expect(detailed).toContain('"t3Version":"0.12.0"')
  })
})
