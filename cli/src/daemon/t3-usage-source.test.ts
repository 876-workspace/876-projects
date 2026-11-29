import { describe, expect, it, vi, beforeEach } from 'vitest'
import {
  readT3UsageWindows,
  type T3UsageWindow,
  type T3UsageWindowSource,
} from './t3-usage-source.js'
import { readOptionalAccountUsage } from './usage-readers.js'

describe('t3-usage-source narrow integration seam', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('maps T3 usage windows through a fake T3UsageWindowSource with provenance t3', async () => {
    const windows: T3UsageWindow[] = [
      {
        t3InstanceId: 't3_codex_1',
        harnessKey: 'codex',
        bucket: 'codex',
        windowKind: 'five_hour',
        windowMinutes: 300,
        scope: 'account',
        rawId: 't3_win_5h',
        unit: 'tokens',
        used: 750,
        limit: 1000,
        resetsAt: 1763218000,
        observedAt: 1763200000,
      },
      {
        t3InstanceId: 't3_codex_1',
        harnessKey: 'codex',
        bucket: 'codex',
        windowKind: 'weekly',
        windowMinutes: 10080,
        scopeModel: 'gpt-6-1',
        unit: 'requests',
        used: 120,
        limit: 100,
        resetsAt: 1763800000,
        observedAt: 1763200000,
      },
      {
        t3InstanceId: 't3_codex_1',
        harnessKey: 'codex',
        bucket: 'codex',
        windowKind: 'daily',
        unit: 'credits',
        used: 20,
        limit: 20,
        usedPercent: 100,
        confidence: 'medium',
        resetsAt: 1763199000,
        observedAt: 1763200000,
      },
    ]

    const fakeSource: T3UsageWindowSource = {
      readWindows: vi.fn(async () => windows),
    }

    const result = await readT3UsageWindows(fakeSource, {
      machineId: 'hz1',
      accountRef: 'acct_ref_codex_1',
      harnessKey: 'codex',
      t3InstanceId: 't3_codex_1',
      confidence: 'high',
    })

    expect(fakeSource.readWindows).toHaveBeenCalledWith({
      t3InstanceId: 't3_codex_1',
      harnessKey: 'codex',
    })
    expect(result).toEqual([
      {
        observedOnMachineId: 'hz1',
        harnessKey: 'codex',
        accountRef: 'acct_ref_codex_1',
        bucket: 'codex',
        windowKind: 'five_hour',
        windowMinutes: 300,
        scope: 'account',
        rawId: 't3_win_5h',
        scopeModel: null,
        unit: 'tokens',
        used: 750,
        limit: 1000,
        usedPercent: 75,
        state: 'available',
        provenance: 't3',
        confidence: 'high',
        resetsAt: 1763218000,
        observedAt: 1763200000,
      },
      {
        observedOnMachineId: 'hz1',
        harnessKey: 'codex',
        accountRef: 'acct_ref_codex_1',
        bucket: 'codex',
        windowKind: 'weekly',
        windowMinutes: 10080,
        scope: 'account',
        rawId: null,
        scopeModel: 'gpt-6-1',
        unit: 'requests',
        used: 120,
        limit: 100,
        usedPercent: 100,
        state: 'exhausted',
        provenance: 't3',
        confidence: 'high',
        resetsAt: 1763800000,
        observedAt: 1763200000,
      },
      {
        observedOnMachineId: 'hz1',
        harnessKey: 'codex',
        accountRef: 'acct_ref_codex_1',
        bucket: 'codex',
        windowKind: 'daily',
        windowMinutes: null,
        scope: 'account',
        rawId: null,
        scopeModel: null,
        unit: 'credits',
        used: 20,
        limit: 20,
        usedPercent: 100,
        state: 'available',
        provenance: 't3',
        confidence: 'medium',
        resetsAt: 1763199000,
        observedAt: 1763200000,
      },
    ])
  })

  it('flows through readOptionalAccountUsage alongside OpenRouter API key readers', async () => {
    const fakeSource: T3UsageWindowSource = {
      readWindows: vi.fn(async () => [
        {
          t3InstanceId: 't3_or_1',
          harnessKey: 'openrouter',
          bucket: 'openrouter',
          windowKind: 't3_session',
          unit: 'requests',
          used: 4,
          limit: 10,
          observedAt: 1763200000,
        },
      ]),
    }
    const fakeFetch: typeof fetch = vi.fn(async (input) => {
      if (String(input).endsWith('/key')) {
        return new Response(
          JSON.stringify({ data: { limit: 50, limit_remaining: 25 } }),
          { status: 200 }
        )
      }
      return new Response('{}', { status: 404 })
    })

    const combined = await readOptionalAccountUsage({
      machineId: 'hz1',
      accountRef: 'or_ref',
      harnessKey: 'openrouter',
      t3InstanceId: 't3_or_1',
      t3Source: fakeSource,
      apiKeyEnv: 'SYNTH_OR_KEY',
      env: { SYNTH_OR_KEY: 'sk-or-synthetic-unused-0000' },
      observedAt: 1763200000,
      fetch: fakeFetch,
    })

    expect(combined.map((row) => [row.provenance, row.windowKind])).toEqual([
      ['t3', 't3_session'],
      ['reader', 'balance'],
    ])
  })
})
