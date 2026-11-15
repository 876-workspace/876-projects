import { describe, expect, it } from 'vitest'
import {
  agentLine,
  machineFactsSchema,
  machineHeartbeatResponseSchema,
  machineHeartbeatSchema,
  observedProcessSchema,
  type FleetAgent,
} from './machines.js'

const baseFacts = {
  os: 'linux',
  arch: 'x64',
  kernel: '6.8.0',
  cpuModel: 'AMD EPYC',
  cpuCount: 4,
  totalMemoryBytes: 8_000_000_000,
  diskTotalBytes: 100_000_000_000,
  diskFreeBytes: 50_000_000_000,
  osFingerprint: 'a'.repeat(64),
}

describe('machine T3 schemas and formatting', () => {
  it('accepts optional T3 metadata on machine facts and heartbeats', () => {
    const linked = [
      {
        id: 'env_remote',
        label: 'Workstation',
        url: 'https://t3.example.test',
        status: 'connected',
      },
    ]
    const facts = machineFactsSchema.parse({
      ...baseFacts,
      t3EnvironmentId: 'env_local',
      t3Version: '0.12.0',
      t3LinkedEnvironments: linked,
    })
    expect(facts.t3EnvironmentId).toBe('env_local')
    expect(facts.t3Version).toBe('0.12.0')
    expect(facts.t3LinkedEnvironments).toEqual(linked)

    const heartbeat = machineHeartbeatSchema.parse({
      t3EnvironmentId: 'env_local',
      t3Version: '0.12.1',
      t3LinkedEnvironments: linked,
      processes: [
        observedProcessSchema.parse({
          pid: 4242,
          startTime: '100',
          harness: 'codex',
          parents: [{ pid: 4000, name: 't3' }],
          cwd: '/repo',
          cpuPercent: 1.5,
          rssBytes: 4096,
          account: null,
          executionId: 'agex_1',
          protected: false,
          protectedReason: null,
          t3Thread: true,
          threadRef: 'thr_123',
          runRef: 'turn_456',
        }),
      ],
    })
    expect(heartbeat.processes?.[0]).toMatchObject({
      t3Thread: true,
      threadRef: 'thr_123',
      runRef: 'turn_456',
    })
  })

  it('validates acceptedT3Executions on heartbeat responses', () => {
    const parsed = machineHeartbeatResponseSchema.parse({
      draining: false,
      repositories: [{ id: 'repo_1', url: 'https://github.com/org/repo' }],
      acceptedT3Executions: [
        {
          executionId: 'agex_1',
          organizationId: 'org_1',
          threadRef: 'thr_123',
          runRef: null,
          environmentUrl: 'https://t3.example.test',
        },
      ],
    })
    expect(parsed.acceptedT3Executions).toHaveLength(1)
  })

  it('keeps standard agentLine output intact and appends T3 markers when present', () => {
    const baseAgent: FleetAgent = {
      provenance: 'reported',
      harness: 'codex',
      account: 'work',
      model: 'gpt-5',
      runId: 'run_1',
      executionId: 'agex_1',
      pid: 9001,
      state: 'running',
      linked: true,
      protected: false,
      startedAt: 1000,
      cwd: '/repo',
    }
    expect(agentLine(baseAgent, 1030)).toBe(
      '  codex · work · gpt-5 · run run_1 · running · reported · 1m · pid 9001'
    )
    expect(
      agentLine(
        {
          ...baseAgent,
          t3Thread: true,
          threadRef: 'thr_123',
        },
        1030
      )
    ).toBe(
      '  codex · work · gpt-5 · run run_1 · running · reported · 1m · pid 9001 · t3-thread · thread:thr_123'
    )
  })
})
