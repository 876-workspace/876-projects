import { describe, expect, it } from 'vitest'
import type { FleetStatus } from '@876/projects'
import {
  explainLimitReached,
  type LimitUsageSession,
} from './limit-explanation.js'
import { formatServerFleet, commandFleet } from './fleet-command.js'

const now = 1_800_000_000
const at = (offset: number) => now + offset

const reading = (over: Record<string, unknown> = {}) => ({
  harnessKey: 'codex',
  accountRef: 'ref_codex',
  bucket: 'codex',
  windowKind: 'five_hour',
  windowMinutes: 300,
  scope: 'account',
  rawId: null,
  scopeModel: null,
  unit: null,
  used: null,
  limit: null,
  usedPercent: 100,
  state: 'exhausted',
  provenance: 'reported',
  confidence: 'high',
  resetsAt: at(3600 * 3),
  resetsIn: null,
  observedAt: at(-60),
  observedOnMachineId: 'm_hz',
  ...over,
})

const fleet = (windows = [reading()]) =>
  ({
    object: 'fleet',
    protectedRules: [],
    suspendedRoutes: [],
    machines: [
      {
        object: 'machine',
        id: 'm_hz',
        label: 'hz-main',
        role: 'agents',
        online: true,
        draining: false,
        sampledAt: now,
        lastHeartbeatAt: now,
        snapshot: null,
        learnedLimits: [],
        agents: [],
        stopCandidates: [],
        cleanup: null,
      },
    ],
    accounts: [
      {
        accountRef: 'ref_codex',
        providerKey: 'openai',
        label: 'codex',
        kind: 'subscription',
        planLabel: 'ChatGPT Plus',
        status: 'active',
        machines: ['m_hz'],
        nextAvailableAt: null,
        windows,
        stale: false,
        tightestWindow: null,
        suspendedModels: [],
        collector: null,
        history: [
          {
            harnessKey: 'codex',
            bucket: 'codex',
            windowKind: 'five_hour',
            scopeModel: null,
            points: [
              [at(-7200), 10],
              [at(-4320), 24],
              [at(-60), 100],
            ],
          },
        ],
      },
    ],
  }) as unknown as FleetStatus

const session = (
  id: string,
  started: number,
  ended: number | null,
  tokens: LimitUsageSession['runtimeSummary']
) =>
  ({
    id,
    title: id,
    startedAt: new Date(started * 1000).toISOString(),
    endedAt: ended === null ? null : new Date(ended * 1000).toISOString(),
    identity: {
      harness: { value: 'codex', source: 'reported' },
      harnessVersion: { value: null, source: null },
      model: { value: 'gpt-6.2-sol', source: 'reported' },
      reasoningEffort: { value: null, source: null },
      role: null,
      typeName: null,
    },
    runtimeSummary: tokens,
  }) as LimitUsageSession

describe('explaining a reached limit', () => {
  it('names the reading, the one before it and the Executions in between with their tokens', () => {
    const tokens = {
      tokens: { in: 4600, out: 200, cached: 0 },
    } as LimitUsageSession['runtimeSummary']
    const lines = explainLimitReached(
      fleet().accounts[0]!,
      fleet(),
      [
        session('agex_probe', at(-3000), at(-2900), tokens),
        session('agex_old', at(-20000), at(-10000), undefined),
      ],
      now
    )
    expect(lines[0]).toMatch(
      new RegExp(
        `^    limit reached in codex/five_hour: read at ${new Date(at(-60) * 1000).toISOString().replace(/[.]/g, '\\.')} · source: .+ · on hz-main$`
      )
    )
    expect(lines.slice(1)).toEqual([
      `    before that: 24% used at ${new Date(at(-4320) * 1000).toISOString()}`,
      '    Executions on codex between those readings (account not recorded per Execution):',
      '      agex_probe gpt-6.2-sol · 4600 in, 200 out, 0 cached tokens',
    ])
  })

  it('says when no Execution ran between the readings, and stays empty below the limit', () => {
    const lines = explainLimitReached(fleet().accounts[0]!, fleet(), [], now)
    expect(lines.at(-1)).toContain(
      'no Execution on codex is recorded between those readings'
    )
    const below = fleet([reading({ usedPercent: 40, state: 'available' })])
    expect(explainLimitReached(below.accounts[0]!, below, [], now)).toEqual([])
  })

  it('prints the explanation under the limit-reached account in fleet status', async () => {
    const logs: string[] = []
    const code = await commandFleet(
      '/home/u',
      { log: (line) => logs.push(line) },
      ['status'],
      {
        local: async () => ({ id: 'm_hz', label: 'hz-main' }),
        readFleet: async () =>
          fleet([
            reading({
              observedAt: Math.floor(Date.now() / 1000) - 60,
              resetsAt: Math.floor(Date.now() / 1000) + 3600,
            }),
          ]),
        listSessions: async () => [],
        client: { call: async () => ({}) } as never,
      }
    )
    expect(code).toBe(0)
    const text = logs.join('\n')
    expect(text).toContain('codex (openai) · ChatGPT Plus · limit reached')
    expect(text).toContain('limit reached in codex/five_hour: read at')
    expect(formatServerFleet(fleet(), now)).not.toContain('limit reached in')
  })
})
