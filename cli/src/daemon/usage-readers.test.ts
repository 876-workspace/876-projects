import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi, beforeEach } from 'vitest'

import type { DaemonHttpApi } from '@876/projects/agent-daemon'
import type { AgentSession } from '@876/projects'

import { createDaemonApi, type DaemonApi } from './api.js'
import { Engine } from './engine.js'
import { queueHeartbeats } from './heartbeat.js'
import type { Journal } from './journal.js'
import type { Outbox, QueuedOp } from './outbox.js'
import { emptyState, type Entry } from './state.js'
import {
  buildFingerprint,
  readAgyTier,
  readAgyUsage,
  readClaudeSession,
  readClaudeUsage,
  readCodexRollout,
  readOpenRouterUsage,
  readVercelGatewayUsage,
} from './usage-readers.js'
import * as sessionArtifacts from './session-artifacts.js'

const FIXTURES_DIR = join(__dirname, '__fixtures__', 'usage')

describe('usage-readers', () => {
  it('maps noisy agy usage output to independent Claude/GPT and Gemini buckets', () => {
    const bucket = (name: string, remaining_fraction: number) => ({
      name, buckets: [{ window: 'weekly', remaining_fraction }],
    })
    const json = JSON.stringify({ command: { data: { groups: [
      bucket('Claude and GPT models', 0),
      bucket('Gemini Flash', 0.5),
      bucket('Gemini Pro Orchestrator', 0.75),
    ] } } })
    expect(readAgyUsage(`loading\n${json}\ndone`, { accountRef: 'agy2', observedAt: 1000 }))
      .toEqual([
        expect.objectContaining({ bucket: 'claude', state: 'exhausted', usedPercent: 100 }),
        expect.objectContaining({ bucket: 'gemini', state: 'available', usedPercent: 50 }),
        expect.objectContaining({ bucket: 'gemini', state: 'available', usedPercent: 25 }),
      ])
  })

  it('parses live agy /usage JSON with Gemini Models and Claude/GPT groups, skipping disabled windows and epoch-0 resets', () => {
    const livePayload = JSON.stringify({
      command: {
        name: 'usage',
        data: {
          groups: [
            {
              name: 'Gemini Models',
              buckets: [
                {
                  id: 'gemini-weekly',
                  window: 'weekly',
                  remaining_fraction: 0.9,
                  reset_time: '2026-12-03T20:00:00Z',
                  disabled: false,
                },
                {
                  id: 'gemini-5h',
                  window: '5h',
                  remaining_fraction: 1,
                  reset_time: '1970-01-01T00:00:00Z',
                  disabled: false,
                },
              ],
            },
            {
              name: 'Claude and GPT models',
              buckets: [
                {
                  id: '3p-weekly',
                  window: 'weekly',
                  remaining_fraction: 0,
                  reset_time: '2026-12-04T15:00:00Z',
                  description: "You've hit your weekly limit.",
                  disabled: false,
                },
                {
                  id: '3p-5h',
                  window: '5h',
                  remaining_fraction: 1,
                  disabled: true,
                },
              ],
            },
            {
              name: 'Third-party pool',
              buckets: [
                { id: '3p-extra', window: '5h', remaining_fraction: 0.4 },
              ],
            },
          ],
        },
      },
      usage: { input_tokens: 0, output_tokens: 0 },
    })
    const rows = readAgyUsage(livePayload, { accountRef: 'agy-live', observedAt: 2000 })
    expect(rows).toEqual([
      expect.objectContaining({
        bucket: 'gemini',
        windowKind: 'weekly',
        rawId: 'gemini-weekly',
        state: 'available',
        usedPercent: 10,
        resetsAt: Math.floor(Date.parse('2026-12-03T20:00:00Z') / 1000),
      }),
      expect.objectContaining({
        bucket: 'gemini',
        windowKind: 'five_hour',
        rawId: 'gemini-5h',
        state: 'available',
        usedPercent: 0,
        resetsAt: null,
      }),
      expect.objectContaining({
        bucket: 'claude',
        windowKind: 'weekly',
        rawId: '3p-weekly',
        state: 'exhausted',
        usedPercent: 100,
        resetsAt: Math.floor(Date.parse('2026-12-04T15:00:00Z') / 1000),
      }),
      expect.objectContaining({
        bucket: 'claude',
        windowKind: 'five_hour',
        rawId: '3p-extra',
        state: 'available',
        usedPercent: 60,
      }),
    ])
  })

  it('strips ANSI escapes and unwraps JSON result envelopes in readClaudeUsage', () => {
    const observedAt = Math.floor(Date.parse('2026-11-15T00:00:00Z') / 1000)
    const ansi =
      '\u001b[1mCurrent session:\u001b[0m 25% used · resets Nov 15, 2:00am (UTC)\n' +
      'Current week (all models): 100% used · resets Nov 20, 1:00am (UTC)\n' +
      'Current week (Sonnet): 40% used\n'
    const rows = readClaudeUsage(JSON.stringify({ result: ansi }), {
      accountRef: 'claude2',
      observedAt,
    })
    expect(rows).toEqual([
      expect.objectContaining({
        bucket: 'claude',
        windowKind: 'five_hour',
        scope: 'account',
        usedPercent: 25,
        state: 'available',
      }),
      expect.objectContaining({
        bucket: 'claude',
        windowKind: 'weekly',
        scope: 'account',
        usedPercent: 100,
        state: 'exhausted',
      }),
      expect.objectContaining({
        bucket: 'claude',
        windowKind: 'weekly',
        scope: 'model_family',
        scopeModel: 'sonnet',
        usedPercent: 40,
        state: 'available',
      }),
    ])
  })

  it('1. Codex fixture (3 token_count events, rate_limits with primary 300 min and secondary 10080 min) -> 3 observations with exact numbers and ids, and 2 limits (session, weekly)', async () => {
    const text = await readFile(
      join(FIXTURES_DIR, 'codex-rollout.jsonl'),
      'utf8'
    )
    const testAccount = 'codex-account-1'

    const result = readCodexRollout(text, {
      sessionId: 'sess_codex_123',
      machineId: 'host_codex_test',
      accountRef: testAccount,
      fingerprint: 'host_codex_test:codex:hash_dir_1',
    })

    expect(result.observations).toHaveLength(3)

    expect(result.observations[0]).toEqual({
      source: 'history-scan',
      sourceEventId: 'codex:sess_codex_123:1',
      sourceFingerprint: 'host_codex_test:codex:hash_dir_1',
      harnessKey: 'codex',
      rawModel: 'o3-mini',
      inputTokens: 100,
      cachedInputTokens: 20,
      cacheWriteTokens: 10,
      outputTokens: 50,
      reasoningTokens: 15,
      quality: 'reported',
      observedAt: Math.floor(Date.parse('2026-11-09T10:00:00.000Z') / 1000),
    })

    expect(result.observations[1]).toEqual({
      source: 'history-scan',
      sourceEventId: 'codex:sess_codex_123:2',
      sourceFingerprint: 'host_codex_test:codex:hash_dir_1',
      harnessKey: 'codex',
      rawModel: 'o3-mini',
      inputTokens: 200,
      cachedInputTokens: 50,
      cacheWriteTokens: 0,
      outputTokens: 70,
      reasoningTokens: 30,
      quality: 'reported',
      observedAt: Math.floor(Date.parse('2026-11-09T10:05:00.000Z') / 1000),
    })

    expect(result.observations[2]).toEqual({
      source: 'history-scan',
      sourceEventId: 'codex:sess_codex_123:3',
      sourceFingerprint: 'host_codex_test:codex:hash_dir_1',
      harnessKey: 'codex',
      rawModel: 'o3-mini',
      inputTokens: 300,
      cachedInputTokens: 100,
      cacheWriteTokens: 25,
      outputTokens: 80,
      reasoningTokens: 20,
      quality: 'reported',
      observedAt: Math.floor(Date.parse('2026-11-09T10:10:00.000Z') / 1000),
    })

    expect(result.limits).toHaveLength(2)

    expect(result.limits[0]).toEqual({
      observedOnMachineId: 'host_codex_test',
      harnessKey: 'codex',
      accountRef: testAccount,
      windowKind: 'five_hour',
      windowMinutes: 300,
      bucket: 'codex',
      scope: 'account',
      rawId: 'lim_1',
      scopeModel: null,
      unit: 'percent',
      used: 55.0,
      limit: 100,
      state: 'available',
      provenance: 'reported',
      confidence: 'high',
      usedPercent: 55.0,
      resetsAt: 1762689600,
      observedAt: Math.floor(Date.parse('2026-11-09T10:10:00.000Z') / 1000),
    })

    expect(result.limits[1]).toEqual({
      observedOnMachineId: 'host_codex_test',
      harnessKey: 'codex',
      accountRef: testAccount,
      windowKind: 'weekly',
      windowMinutes: 10080,
      bucket: 'codex',
      scope: 'account',
      rawId: 'lim_1',
      scopeModel: null,
      unit: 'percent',
      used: 25.0,
      limit: 100,
      state: 'available',
      provenance: 'reported',
      confidence: 'high',
      usedPercent: 25.0,
      resetsAt: 1763290800,
      observedAt: Math.floor(Date.parse('2026-11-09T10:10:00.000Z') / 1000),
    })
    expect(result.planType).toBe('pro')
  })

  it('returns normalized planType from the last Codex rate_limits and null for unknown values', () => {
    const ctx = {
      sessionId: 'sess_plus',
      machineId: 'host_codex_test',
      accountRef: 'codex-account-plus',
      fingerprint: 'host_codex_test:codex:hash_dir_1',
    }
    const plusText = [
      JSON.stringify({
        type: 'event_msg',
        timestamp: '2026-12-07T10:00:00.000Z',
        payload: {
          type: 'token_count',
          rate_limits: { plan_type: 'free' },
        },
      }),
      JSON.stringify({
        type: 'event_msg',
        timestamp: '2026-12-07T10:05:00.000Z',
        payload: {
          type: 'token_count',
          rate_limits: { plan_type: 'plus' },
        },
      }),
    ].join('\n')
    expect(readCodexRollout(plusText, ctx).planType).toBe('plus')

    const unknownText = JSON.stringify({
      type: 'event_msg',
      timestamp: '2026-12-07T10:05:00.000Z',
      payload: {
        type: 'token_count',
        rate_limits: { plan_type: 'mystery_tier' },
      },
    })
    expect(readCodexRollout(unknownText, ctx).planType).toBeNull()
  })

  it('extracts normalized Antigravity tier from /usage JSON and rejects unknown tiers', () => {
    const withTier = (tier: unknown) =>
      JSON.stringify({ command: { name: 'usage', data: { tier, groups: [] } } })
    expect(readAgyTier(`loading\n${withTier('Pro')}\ndone`)).toBe('pro')
    expect(readAgyTier(withTier('FREE'))).toBe('free')
    expect(readAgyTier(withTier('ultra'))).toBe('ultra')
    expect(readAgyTier(withTier('secret-tier'))).toBeNull()
    expect(
      readAgyTier(JSON.stringify({ command: { name: 'usage', data: { groups: [] } } }))
    ).toBeNull()
  })

  it('2. Claude fixture (5 usage lines, one duplicated, one <synthetic>) -> 3 observations with exact numbers, including the input sum rule', async () => {
    const text = await readFile(
      join(FIXTURES_DIR, 'claude-session.jsonl'),
      'utf8'
    )

    const result = readClaudeSession(text, {
      sessionId: 'sess_claude_456',
      fingerprint: 'host_claude_test:claude-code:hash_dir_2',
    })

    expect(result.observations).toHaveLength(3)

    // First line: inputTokens = 1000 + 300 (cache read) + 200 (cache write) = 1500
    expect(result.observations[0]).toEqual({
      source: 'history-scan',
      sourceEventId: 'claude:sess_claude_456:msg_1:req_1',
      sourceFingerprint: 'host_claude_test:claude-code:hash_dir_2',
      harnessKey: 'claude-code',
      rawModel: 'claude-3-5-sonnet-20241022',
      inputTokens: 1500,
      cachedInputTokens: 300,
      cacheWriteTokens: 200,
      outputTokens: 150,
      reasoningTokens: 0,
      quality: 'reported',
      observedAt: Math.floor(Date.parse('2026-11-09T11:00:00.000Z') / 1000),
    })

    // Third line (<synthetic>) was skipped; line 4 is sidechain subagent:
    // inputTokens = 400 + 100 + 50 = 550
    expect(result.observations[1]).toEqual({
      source: 'history-scan',
      sourceEventId: 'claude:sess_claude_456:msg_3:req_3',
      sourceFingerprint: 'host_claude_test:claude-code:hash_dir_2',
      harnessKey: 'claude-code',
      rawModel: 'claude-3-5-haiku-20241022',
      inputTokens: 550,
      cachedInputTokens: 100,
      cacheWriteTokens: 50,
      outputTokens: 80,
      reasoningTokens: 0,
      quality: 'reported',
      observedAt: Math.floor(Date.parse('2026-11-09T11:10:00.000Z') / 1000),
    })

    // Line 5: inputTokens = 2000 + 500 + 100 = 2600
    expect(result.observations[2]).toEqual({
      source: 'history-scan',
      sourceEventId: 'claude:sess_claude_456:msg_4:req_4',
      sourceFingerprint: 'host_claude_test:claude-code:hash_dir_2',
      harnessKey: 'claude-code',
      rawModel: 'claude-3-5-sonnet-20241022',
      inputTokens: 2600,
      cachedInputTokens: 500,
      cacheWriteTokens: 100,
      outputTokens: 300,
      reasoningTokens: 0,
      quality: 'reported',
      observedAt: Math.floor(Date.parse('2026-11-09T11:15:00.000Z') / 1000),
    })
  })

  it('3. Malformed lines are skipped without throwing', async () => {
    const text = await readFile(join(FIXTURES_DIR, 'malformed.jsonl'), 'utf8')

    let codexResult: ReturnType<typeof readCodexRollout> | undefined
    expect(() => {
      codexResult = readCodexRollout(text, {
        sessionId: 'sess_malformed',
        machineId: 'host_test',
        accountRef: '0'.repeat(64),
        fingerprint: 'fp',
      })
    }).not.toThrow()

    expect(codexResult?.observations).toHaveLength(1)
    expect(codexResult?.observations[0].inputTokens).toBe(50)
    expect(codexResult?.limits).toHaveLength(0)

    let claudeResult: ReturnType<typeof readClaudeSession> | undefined
    expect(() => {
      claudeResult = readClaudeSession(text, {
        sessionId: 'sess_malformed',
        fingerprint: 'fp',
      })
    }).not.toThrow()
    expect(claudeResult?.observations).toHaveLength(0)
  })

  it('skips readings with a malformed number instead of poisoning the batch', () => {
    const line = (usage: Record<string, unknown>) =>
      JSON.stringify({
        type: 'event_msg',
        timestamp: '2026-11-09T10:00:00.000Z',
        payload: { type: 'token_count', info: { last_token_usage: usage } },
      })
    const text = [
      line({ input_tokens: 'abc', output_tokens: 1 }),
      line({ input_tokens: 1.5, output_tokens: 1 }),
      line({ input_tokens: -3, output_tokens: 1 }),
      line({ input_tokens: 10, output_tokens: 2 }),
    ].join('\n')
    const result = readCodexRollout(text, {
      sessionId: 's',
      machineId: 'h',
      accountRef: '0'.repeat(64),
      fingerprint: 'fp',
    })
    expect(result.observations).toHaveLength(1)
    // The event number still counts skipped readings, so ids stay stable between scans.
    expect(result.observations[0]).toMatchObject({
      sourceEventId: 'codex:s:4',
      inputTokens: 10,
      outputTokens: 2,
    })
  })

  it('skips a limit window without a valid used_percent and keeps one entry per window kind', () => {
    const rate = (primary: unknown, secondary: unknown) =>
      JSON.stringify({
        type: 'event_msg',
        timestamp: '2026-11-09T10:00:00.000Z',
        payload: {
          type: 'token_count',
          info: { last_token_usage: { input_tokens: 1, output_tokens: 1 } },
          rate_limits: { primary, secondary },
        },
      })
    const ctx = {
      sessionId: 's',
      machineId: 'h',
      accountRef: '0'.repeat(64),
      fingerprint: 'fp',
    }
    const missing = readCodexRollout(
      rate(
        { window_minutes: 300 },
        { used_percent: 20, window_minutes: 10080 }
      ),
      ctx
    )
    expect(missing.limits.map((l) => [l.windowKind, l.usedPercent])).toEqual([
      ['weekly', 20],
    ])
    const bothWeekly = readCodexRollout(
      rate(
        { used_percent: 10, window_minutes: 10080 },
        { used_percent: 20, window_minutes: 10080 }
      ),
      ctx
    )
    expect(bothWeekly.limits.map((l) => [l.windowKind, l.usedPercent])).toEqual(
      [['weekly', 10]]
    )
  })

  it('skips Claude usage lines that have neither a message id nor a request id', () => {
    const line = (message: Record<string, unknown>, requestId?: string) =>
      JSON.stringify({
        timestamp: '2026-11-09T11:00:00.000Z',
        ...(requestId ? { requestId } : {}),
        message: {
          model: 'claude-x',
          usage: { input_tokens: 5, output_tokens: 1 },
          ...message,
        },
      })
    const result = readClaudeSession(
      [line({}), line({}), line({ id: 'm1' }, 'r1')].join('\n'),
      { sessionId: 's', fingerprint: 'fp' }
    )
    expect(result.observations.map((o) => o.sourceEventId)).toEqual([
      'claude:s:m1:r1',
    ])
  })

  it('buildFingerprint creates expected colon-separated string', () => {
    const fp = buildFingerprint('host_1', 'codex', '/path/to/sessions')
    expect(fp).toMatch(/^host_1:codex:[0-9a-f]{64}$/)
  })

  it('readOpenRouterUsage reads key budget, free daily quota, and account credits from the official API without leaking the key', async () => {
    const fakeSecret = 'sk-or-synthetic-test-000000000000'
    const calls: Array<{ url: string; auth: string | null }> = []
    const fakeFetch: typeof fetch = vi.fn(async (input, init) => {
      const url = String(input)
      const headers = new Headers(init?.headers)
      calls.push({ url, auth: headers.get('authorization') })
      if (url.endsWith('/key')) {
        return new Response(
          JSON.stringify({
            data: {
              limit: 20,
              limit_remaining: 5,
              usage: 15,
              limit_reset: 'weekly',
              free_model_daily_requests: { limit: 50, remaining: 0, usage: 50 },
            },
          }),
          { status: 200 }
        )
      }
      if (url.endsWith('/credits')) {
        return new Response(
          JSON.stringify({ data: { total_credits: 100, total_usage: 40 } }),
          { status: 200 }
        )
      }
      return new Response('not found', { status: 404 })
    })

    const rows = await readOpenRouterUsage({
      machineId: 'm_or_1',
      accountRef: 'or-account-ref-1',
      apiKeyEnv: 'SYNTH_OPENROUTER_KEY',
      env: { SYNTH_OPENROUTER_KEY: fakeSecret },
      observedAt: 1763200000,
      fetch: fakeFetch,
      baseUrl: 'https://openrouter.example.test/api/v1',
    })

    expect(calls).toEqual([
      {
        url: 'https://openrouter.example.test/api/v1/key',
        auth: `Bearer ${fakeSecret}`,
      },
      {
        url: 'https://openrouter.example.test/api/v1/credits',
        auth: `Bearer ${fakeSecret}`,
      },
    ])
    expect(rows).toEqual([
      {
        observedOnMachineId: 'm_or_1',
        harnessKey: 'openrouter',
        accountRef: 'or-account-ref-1',
        bucket: 'openrouter',
        windowKind: 'weekly',
        windowMinutes: 10080,
        scope: 'account',
        rawId: 'openrouter:key',
        scopeModel: null,
        unit: 'usd',
        used: 15,
        limit: 20,
        usedPercent: 75,
        state: 'available',
        provenance: 'reader',
        confidence: 'high',
        resetsAt: expect.any(Number),
        observedAt: 1763200000,
      },
      {
        observedOnMachineId: 'm_or_1',
        harnessKey: 'openrouter',
        accountRef: 'or-account-ref-1',
        bucket: 'openrouter:free',
        windowKind: 'daily',
        windowMinutes: 1440,
        scope: 'model_family',
        rawId: 'openrouter:free_daily',
        scopeModel: ':free',
        unit: 'requests',
        used: 50,
        limit: 50,
        usedPercent: 100,
        state: 'exhausted',
        provenance: 'reader',
        confidence: 'high',
        resetsAt: null,
        observedAt: 1763200000,
      },
      {
        observedOnMachineId: 'm_or_1',
        harnessKey: 'openrouter',
        accountRef: 'or-account-ref-1',
        bucket: 'openrouter',
        windowKind: 'credits',
        windowMinutes: null,
        scope: 'account',
        rawId: 'openrouter:credits',
        scopeModel: null,
        unit: 'usd',
        used: 40,
        limit: 100,
        usedPercent: 40,
        state: 'available',
        provenance: 'reader',
        confidence: 'high',
        resetsAt: null,
        observedAt: 1763200000,
      },
    ])
    expect(JSON.stringify(rows)).not.toContain(fakeSecret)
  })

  it('readOpenRouterUsage returns [] when env var is missing or API returns errors', async () => {
    const fetchMock = vi.fn(async () => new Response('unauthorized', { status: 401 }))
    expect(
      await readOpenRouterUsage({
        machineId: 'm_1',
        accountRef: 'or_ref',
        apiKeyEnv: 'MISSING_OPENROUTER_KEY',
        env: {},
        fetch: fetchMock as typeof fetch,
      })
    ).toEqual([])
    expect(fetchMock).not.toHaveBeenCalled()

    expect(
      await readOpenRouterUsage({
        machineId: 'm_1',
        accountRef: 'or_ref',
        apiKeyEnv: 'SYNTH_OPENROUTER_KEY',
        env: { SYNTH_OPENROUTER_KEY: 'sk-or-synthetic-bad-key-0000' },
        fetch: fetchMock as typeof fetch,
      })
    ).toEqual([])
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('readVercelGatewayUsage derives a five-hour window from the live credits response', async () => {
    const fakeSecret = 'synthetic-vercel-gateway-key'
    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe('https://ai-gateway.example.test/v1/credits')
      expect(new Headers(init?.headers).get('authorization')).toBe(`Bearer ${fakeSecret}`)
      return new Response(
        '{"balance":"0","token_pass":{"granted":"5","remaining":"4.9451796392","resets_at":"2027-01-19T08:00:00.000Z","window":{"limit":"1","resets_at":"2026-12-20T00:02:50.423Z","started_at":"2026-12-19T19:02:50.423Z","used":"0.0548203608"}},"total_used":"0.0548203608"}',
        { status: 200 }
      )
    })

    const rows = await readVercelGatewayUsage({
      machineId: 'm_vercel_1',
      accountRef: 'vercel-ref-1',
      apiKeyEnv: 'SYNTH_VERCEL_GATEWAY_KEY',
      env: { SYNTH_VERCEL_GATEWAY_KEY: fakeSecret },
      observedAt: Math.floor(Date.parse('2026-12-19T20:00:00Z') / 1000),
      fetch: fetchMock as typeof fetch,
      baseUrl: 'https://ai-gateway.example.test/v1/',
    })

    expect(rows).toEqual([
      expect.objectContaining({
        rawId: 'vercel-gateway:window',
        bucket: 'vercel-gateway',
        windowKind: 'five_hour',
        windowMinutes: 300,
        unit: 'usd',
        used: 0.0548203608,
        limit: 1,
        usedPercent: 5.5,
        state: 'available',
        resetsAt: Math.floor(Date.parse('2026-12-20T00:02:50.423Z') / 1000),
        scope: 'account',
        provenance: 'reader',
      }),
      expect.objectContaining({
        rawId: 'vercel-gateway:pass',
        bucket: 'vercel-gateway:pass',
        windowKind: 'monthly',
        windowMinutes: 43200,
        unit: 'usd',
        used: 0.05,
        limit: 5,
        usedPercent: 1,
        state: 'available',
        resetsAt: Math.floor(Date.parse('2027-01-19T08:00:00.000Z') / 1000),
      }),
      expect.objectContaining({
        rawId: 'vercel-gateway:balance',
        bucket: 'vercel-gateway:balance',
        windowKind: 'balance',
        windowMinutes: null,
        unit: 'usd',
        used: 0.0548203608,
        limit: null,
        usedPercent: null,
        state: 'available',
        resetsAt: null,
      }),
    ])
    expect(JSON.stringify(rows)).not.toContain(fakeSecret)
  })

  it('readVercelGatewayUsage derives a daily window from a 24-hour response span', async () => {
    const observedAt = Math.floor(Date.parse('2026-12-19T20:00:00Z') / 1000)
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          balance: '0',
          total_used: '0.04',
          token_pass: {
            granted: '5',
            remaining: '4.96',
            resets_at: new Date((observedAt + 30 * 86400) * 1000).toISOString(),
            window: {
              limit: '1',
              used: '0.04',
              started_at: new Date((observedAt - 2 * 3600) * 1000).toISOString(),
              resets_at: new Date((observedAt + 22 * 3600) * 1000).toISOString(),
            },
          },
        }),
        { status: 200 }
      )
    )
    const rows = await readVercelGatewayUsage({
      machineId: 'm_1',
      accountRef: 'vercel-ref-1',
      apiKeyEnv: 'SYNTH_KEY',
      env: { SYNTH_KEY: 'synthetic' },
      observedAt,
      fetch: fetchMock as typeof fetch,
    })
    expect(rows.find((row) => row.rawId === 'vercel-gateway:window')).toMatchObject({
      windowKind: 'daily',
      windowMinutes: 1440,
    })
    expect(rows.find((row) => row.rawId === 'vercel-gateway:pass')).toMatchObject({
      windowKind: 'monthly',
      windowMinutes: 43200,
    })
  })

  it('readVercelGatewayUsage names an unrecognized response span window_<minutes>m', async () => {
    const observedAt = Math.floor(Date.parse('2026-12-19T20:00:00Z') / 1000)
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          total_used: '0.04',
          token_pass: {
            granted: '5',
            remaining: '4.96',
            window: {
              limit: '1',
              used: '0.04',
              started_at: new Date((observedAt - 3600) * 1000).toISOString(),
              resets_at: new Date((observedAt + 3 * 3600) * 1000).toISOString(),
            },
          },
        }),
        { status: 200 }
      )
    )
    const rows = await readVercelGatewayUsage({
      machineId: 'm_1',
      accountRef: 'vercel-ref-1',
      apiKeyEnv: 'SYNTH_KEY',
      env: { SYNTH_KEY: 'synthetic' },
      observedAt,
      fetch: fetchMock as typeof fetch,
    })
    expect(rows.find((row) => row.rawId === 'vercel-gateway:window')).toMatchObject({
      windowKind: 'window_240m',
      windowMinutes: 240,
    })
  })

  it('readVercelGatewayUsage marks a spent daily window exhausted', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          total_used: '1',
          token_pass: {
            granted: '5',
            remaining: '4',
            window: {
              limit: '1',
              used: '1',
              started_at: '2026-12-19T07:30:00Z',
              resets_at: '2026-12-20T07:30:00Z',
            },
          },
        }),
        { status: 200 }
      )
    )
    const rows = await readVercelGatewayUsage({
      machineId: 'm_1',
      accountRef: 'vercel-ref-1',
      apiKeyEnv: 'SYNTH_KEY',
      env: { SYNTH_KEY: 'synthetic' },
      observedAt: Math.floor(Date.parse('2026-12-19T20:00:00Z') / 1000),
      fetch: fetchMock as typeof fetch,
    })
    expect(rows.find((row) => row.rawId === 'vercel-gateway:window')).toMatchObject({
      used: 1,
      limit: 1,
      usedPercent: 100,
      state: 'exhausted',
    })
  })

  it('readVercelGatewayUsage falls back to reset inference only when started_at is missing', async () => {
    const observedAt = Math.floor(Date.parse('2026-12-19T21:00:00Z') / 1000)
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          total_used: '0.04',
          token_pass: {
            granted: '5',
            remaining: '4.96',
            resets_at: new Date((observedAt + 20 * 86400) * 1000).toISOString(),
            window: {
              limit: '1',
              used: '0.04',
              resets_at: new Date((observedAt + 3 * 3600) * 1000).toISOString(),
            },
          },
        }),
        { status: 200 }
      )
    )
    const rows = await readVercelGatewayUsage({
      machineId: 'm_1',
      accountRef: 'vercel-ref-1',
      apiKeyEnv: 'SYNTH_KEY',
      env: { SYNTH_KEY: 'synthetic' },
      observedAt,
      fetch: fetchMock as typeof fetch,
    })
    expect(rows.find((row) => row.rawId === 'vercel-gateway:window')).toMatchObject({
      windowKind: 'five_hour',
      windowMinutes: 300,
    })

    const farReset = await readVercelGatewayUsage({
      machineId: 'm_1',
      accountRef: 'vercel-ref-1',
      apiKeyEnv: 'SYNTH_KEY',
      env: { SYNTH_KEY: 'synthetic' },
      observedAt,
      fetch: vi.fn(async () =>
        new Response(
          JSON.stringify({
            total_used: '0.04',
            token_pass: {
              granted: '5',
              remaining: '4.96',
              window: {
                limit: '1',
                used: '0.04',
                resets_at: new Date((observedAt + 48 * 3600) * 1000).toISOString(),
              },
            },
          }),
          { status: 200 }
        )
      ) as typeof fetch,
    })
    expect(farReset.find((row) => row.rawId === 'vercel-gateway:window')).toMatchObject({
      windowKind: 'unknown',
      windowMinutes: null,
    })
  })

  it('readVercelGatewayUsage skips fetching without a key and returns [] on 401', async () => {
    const fetchMock = vi.fn(async () => new Response('unauthorized', { status: 401 }))
    const input = {
      machineId: 'm_1',
      accountRef: 'vercel-ref-1',
      apiKeyEnv: 'SYNTH_KEY',
      fetch: fetchMock as typeof fetch,
    }
    expect(await readVercelGatewayUsage({ ...input, env: {} })).toEqual([])
    expect(fetchMock).not.toHaveBeenCalled()
    expect(
      await readVercelGatewayUsage({ ...input, env: { SYNTH_KEY: 'synthetic' } })
    ).toEqual([])
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe('Engine finalize usage capture', () => {
  function createEngine(options: {
    api?: Partial<DaemonApi>
    enqueue?: ReturnType<typeof vi.fn>
    homeDir?: string
  }) {
    const journal = {
      append: vi.fn().mockResolvedValue(undefined),
    } as unknown as Journal
    const enqueue = options.enqueue ?? vi.fn().mockResolvedValue(undefined)
    const outbox = {
      enqueue,
      flush: vi.fn().mockResolvedValue(undefined),
    } as unknown as Outbox

    const engine = new Engine({
      homeDir: options.homeDir ?? '/tmp/test_home',
      paths: {
        dir: '/tmp/test_home',
        socket: '/tmp/test_home/d.sock',
        lock: '/tmp/test_home/d.lock',
        state: '/tmp/test_home/state.json',
        journal: '/tmp/test_home/journal.jsonl',
        outbox: '/tmp/test_home/outbox.jsonl',
        log: '/tmp/test_home/daemon.log',
        runs: '/tmp/test_home/runs',
      },
      machineId: 'host_test_1',
      state: emptyState(),
      journal,
      outbox,
      api: () => (options.api as DaemonApi) ?? null,
      log: () => {},
      timing: {
        reportWaitMs: 0,
        reportPollMs: 5,
      },
    })

    return { engine, enqueue }
  }

  function mockEntry(overrides: Partial<Entry> = {}): Entry {
    return {
      id: 'entry_test_1',
      managed: false,
      phase: 'exited',
      pid: 5678,
      startTime: '200',
      executionId: 'agex_test_1',
      parentExecutionId: null,
      briefId: null,
      nativeRef: 'codex:sess_codex_123',
      cwd: '/tmp/repo',
      registeredAt: 1000,
      spawnedAt: null,
      baseline: null,
      launch: {
        command: ['codex', '--session-id', 'sess_codex_123'],
        maxRuntimeMs: null,
        after: [],
        minMemoryMb: 50,
        route: null,
        usageAccount: 'codex-personal',
        harness: null,
        model: null,
        account: null,
        reportPath: null,
      },
      deadlineAt: null,
      startupUnconfirmed: false,
      sharedTree: false,
      exit: {
        code: 0,
        signal: null,
        known: true,
        at: 2000,
        cause: 'exit',
        detail: null,
      },
      recoveryReportId: null,
      reportReadyAt: null,
      runtimeStatus: null,
      endReason: null,
      reportId: null,
      seq: 1,
      finalizedAt: null,
      ...overrides,
    }
  }

  it('4. finalize enqueues usage ops when tracking is on and none when it is off or the preference fetch fails', async () => {
    const codexFixture = join(FIXTURES_DIR, 'codex-rollout.jsonl')
    vi.spyOn(sessionArtifacts, 'findTranscript').mockResolvedValue(codexFixture)

    const fakeSession = {
      id: 'agex_test_1',
      rootId: 'agex_test_1',
      parentId: null,
      depth: 0,
      projectId: 'proj_test_1',
      issueId: 'issue_1',
      stage: 'implementing',
      state: 'ended',
      outcome: 'completed',
      identity: {
        harness: { value: 'codex', source: 'observed' },
        harnessVersion: { value: null, source: null },
        model: { value: 'o3-mini', source: 'observed' },
        reasoningEffort: { value: null, source: null },
        role: null,
      },
    } as unknown as AgentSession

    const homeDir = await mkdtemp(join(tmpdir(), 'usage-engine-'))

    // --- Scenario A: tracking is 'on' ---
    {
      const usageTrackingEnabled = vi.fn().mockResolvedValue(true)
      const fakeApi: Partial<DaemonApi> = {
        session: vi.fn().mockResolvedValue(fakeSession),
        usageTrackingEnabled,
      }
      const { engine, enqueue } = createEngine({ api: fakeApi, homeDir })
      const entry = mockEntry()

      await (
        engine as unknown as { finalize: (e: Entry) => Promise<void> }
      ).finalize(entry)

      const usageCalls = enqueue.mock.calls.filter(
        (c) => c[2]?.kind === 'usage'
      )
      expect(usageCalls.length).toBeGreaterThan(0)
      expect(usageCalls[0][1]).toBe('agex_test_1')
      expect(usageCalls[0][0]).toMatch(/^usage:agex_test_1:[0-9a-f]{40}/)
      expect(usageCalls[0][2].body.observations).toHaveLength(3)

      const limitsCalls = enqueue.mock.calls.filter(
        (c) => c[2]?.kind === 'limits'
      )
      expect(limitsCalls.length).toBe(1)
      expect(limitsCalls[0][0]).toMatch(/^limits:host_test_1:\d+$/)
      expect(limitsCalls[0][2].body.snapshots).toHaveLength(2)
      expect(usageTrackingEnabled).toHaveBeenCalledWith('proj_test_1')
      expect(limitsCalls[0][2].body.snapshots[0].accountRef).toBe('codex-personal')
    }

    // --- Scenario B: tracking is 'off' ---
    {
      const fakeApi: Partial<DaemonApi> = {
        session: vi.fn().mockResolvedValue(fakeSession),
        usageTrackingEnabled: vi.fn().mockResolvedValue(false),
      }
      const { engine, enqueue } = createEngine({ api: fakeApi })
      const entry = mockEntry()

      await (
        engine as unknown as { finalize: (e: Entry) => Promise<void> }
      ).finalize(entry)

      const usageCalls = enqueue.mock.calls.filter(
        (c) => c[2]?.kind === 'usage'
      )
      expect(usageCalls).toHaveLength(0)
      const limitsCalls = enqueue.mock.calls.filter(
        (c) => c[2]?.kind === 'limits'
      )
      expect(limitsCalls).toHaveLength(0)
    }

    // Account labels suffice; no auth file is needed for a limit reading.
    {
      const fakeApi: Partial<DaemonApi> = {
        session: vi.fn().mockResolvedValue(fakeSession),
        usageTrackingEnabled: vi.fn().mockResolvedValue(true),
      }
      const { engine, enqueue } = createEngine({ api: fakeApi })
      await (
        engine as unknown as { finalize: (e: Entry) => Promise<void> }
      ).finalize(mockEntry())
      expect(
        enqueue.mock.calls.filter((c) => c[2]?.kind === 'usage').length
      ).toBeGreaterThan(0)
      expect(
        enqueue.mock.calls.filter((c) => c[2]?.kind === 'limits')
      ).toHaveLength(1)
    }

    // --- Scenario B3: the session has no project -> nothing is read or sent ---
    {
      const usageTrackingEnabled = vi.fn().mockResolvedValue(true)
      const fakeApi: Partial<DaemonApi> = {
        session: vi
          .fn()
          .mockResolvedValue({ ...fakeSession, projectId: undefined }),
        usageTrackingEnabled,
      }
      const { engine, enqueue } = createEngine({ api: fakeApi, homeDir })
      await (
        engine as unknown as { finalize: (e: Entry) => Promise<void> }
      ).finalize(mockEntry())
      expect(usageTrackingEnabled).not.toHaveBeenCalled()
      expect(
        enqueue.mock.calls.filter(
          (c) => c[2]?.kind === 'usage' || c[2]?.kind === 'limits'
        )
      ).toHaveLength(0)
    }

    // --- Scenario C: preference fetch fails / throws ---
    {
      const fakeApi: Partial<DaemonApi> = {
        session: vi.fn().mockResolvedValue(fakeSession),
        usageTrackingEnabled: vi
          .fn()
          .mockRejectedValue(new Error('Network offline')),
      }
      const { engine, enqueue } = createEngine({ api: fakeApi })
      const entry = mockEntry()

      await (
        engine as unknown as { finalize: (e: Entry) => Promise<void> }
      ).finalize(entry)

      const usageCalls = enqueue.mock.calls.filter(
        (c) => c[2]?.kind === 'usage'
      )
      expect(usageCalls).toHaveLength(0)
    }
  })
})

describe('Periodic usage capture', () => {
  function periodicEngine(
    api: Partial<DaemonApi>,
    enqueue: ReturnType<typeof vi.fn>
  ) {
    return new Engine({
      homeDir: '/tmp/test_home',
      paths: {
        dir: '/tmp/test_home',
        socket: '/tmp/test_home/d.sock',
        lock: '/tmp/test_home/d.lock',
        state: '/tmp/test_home/state.json',
        journal: '/tmp/test_home/journal.jsonl',
        outbox: '/tmp/test_home/outbox.jsonl',
        log: '/tmp/test_home/daemon.log',
        runs: '/tmp/test_home/runs',
      },
      machineId: 'host_test_1',
      state: emptyState(),
      journal: { append: vi.fn() } as unknown as Journal,
      outbox: { enqueue, flush: vi.fn() } as unknown as Outbox,
      api: () => api as DaemonApi,
      log: () => {},
    })
  }
  const entry = {
    id: 'entry_p',
    executionId: 'agex_p',
    nativeRef: 'codex:sess_codex_123',
    launch: null,
  } as unknown as Entry
  const session = {
    projectId: 'proj_p',
    identity: { model: { value: 'o3-mini' } },
  } as unknown as AgentSession

  it('runs beside the heartbeat, one at a time, and posts only the readings it has not posted', async () => {
    vi.spyOn(sessionArtifacts, 'findTranscript').mockResolvedValue(
      join(FIXTURES_DIR, 'codex-rollout.jsonl')
    )
    let release: (value: AgentSession) => void = () => {}
    const sessionCall = vi.fn(
      () => new Promise<AgentSession>((resolve) => (release = resolve))
    )
    const enqueue = vi.fn().mockResolvedValue(undefined)
    const engine = periodicEngine(
      {
        session: sessionCall,
        usageTrackingEnabled: vi.fn().mockResolvedValue(true),
      },
      enqueue
    )
    const schedule = (
      engine as unknown as {
        scheduleUsageCapture: (e: Entry) => void
      }
    ).scheduleUsageCapture.bind(engine)

    schedule(entry)
    schedule(entry)
    expect(sessionCall).toHaveBeenCalledTimes(1)
    release(session)
    await vi.waitFor(() => expect(enqueue).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve, 20))
    const usageBodies = () =>
      enqueue.mock.calls
        .filter((c) => c[2]?.kind === 'usage')
        .map((c) => c[2].body.observations)
    expect(usageBodies()).toHaveLength(1)
    expect(usageBodies()[0]).toHaveLength(3)

    // A second capture finds nothing new and posts no usage again.
    sessionCall.mockResolvedValue(session as never)
    schedule(entry)
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(usageBodies()).toHaveLength(1)
  })
})

describe('Heartbeat usage tick', () => {
  it('5. The periodic tick enqueues on every 10th tick only', async () => {
    const enqueue = vi.fn().mockResolvedValue(undefined)
    const outbox = { enqueue } as unknown as Outbox

    const liveEntry: Entry = {
      id: 'entry_live_1',
      managed: false,
      phase: 'running',
      pid: 1111,
      startTime: '100',
      executionId: 'agex_live_1',
      parentExecutionId: null,
      briefId: null,
      nativeRef: 'codex:sess_1',
      cwd: '/tmp/repo',
      registeredAt: 1000,
      spawnedAt: null,
      baseline: null,
      launch: null,
      deadlineAt: null,
      startupUnconfirmed: false,
      sharedTree: false,
      exit: null,
      recoveryReportId: null,
      reportReadyAt: null,
      runtimeStatus: null,
      endReason: null,
      reportId: null,
      seq: 1,
      finalizedAt: null,
    }

    const usageHook = vi.fn().mockResolvedValue(undefined)

    // Ticks 1 to 9: usageHook should NOT be called
    for (let tick = 1; tick <= 9; tick++) {
      await queueHeartbeats([liveEntry], outbox, usageHook, tick)
      expect(usageHook).not.toHaveBeenCalled()
    }

    // Tick 10: usageHook should be called once
    await queueHeartbeats([liveEntry], outbox, usageHook, 10)
    expect(usageHook).toHaveBeenCalledTimes(1)
    expect(usageHook).toHaveBeenCalledWith(liveEntry)

    // Ticks 11 to 19: usageHook should not be called again
    for (let tick = 11; tick <= 19; tick++) {
      await queueHeartbeats([liveEntry], outbox, usageHook, tick)
      expect(usageHook).toHaveBeenCalledTimes(1)
    }

    // Tick 20: usageHook called second time
    await queueHeartbeats([liveEntry], outbox, usageHook, 20)
    expect(usageHook).toHaveBeenCalledTimes(2)
  })
})

describe('usageTrackingEnabled', () => {
  const http = (data: unknown) =>
    ({
      session: vi.fn(),
      reports: vi.fn(),
      brief: vi.fn(),
      get: vi.fn().mockResolvedValue({ data, error: null }),
      post: vi.fn(),
    }) as unknown as DaemonHttpApi & { get: ReturnType<typeof vi.fn> }

  it('asks for the own value of the person and reads it', async () => {
    const fake = http([{ key: 'usage.tracking', value: 'on' }])
    expect(
      await createDaemonApi(fake, 'usr_1').usageTrackingEnabled!('prj_1')
    ).toBe(true)
    expect(fake.get).toHaveBeenCalledWith(
      '/preferences?projectId=prj_1&userId=usr_1&keys=usage.tracking',
      expect.anything()
    )
    const off = http([{ key: 'usage.tracking', value: 'off' }])
    expect(
      await createDaemonApi(off, 'usr_1').usageTrackingEnabled!('prj_1')
    ).toBe(false)
  })

  it('fails closed without a person', async () => {
    const fake = http([{ key: 'usage.tracking', value: 'on' }])
    expect(await createDaemonApi(fake).usageTrackingEnabled!('prj_1')).toBe(
      false
    )
    expect(fake.get).not.toHaveBeenCalled()
  })
})

describe('createDaemonApi deliver', () => {
  it('6. deliver routes the new kinds (usage and limits)', async () => {
    const postMock = vi
      .fn()
      .mockResolvedValue({ data: { inserted: 1 }, error: null })
    const fakeHttp: DaemonHttpApi = {
      session: vi.fn(),
      reports: vi.fn(),
      brief: vi.fn(),
      get: vi.fn(),
      post: postMock,
      patch: vi.fn(),
    }

    const api = createDaemonApi(fakeHttp)

    // usage
    const usageOp: QueuedOp = {
      key: 'usage:agex_test_1:abc123',
      executionId: 'agex_test_1',
      kind: 'usage',
      body: { observations: [] },
      createdAt: 1000,
      attempts: 0,
      nextAttemptAt: 1000,
    }
    const usageRes = await api.deliver(usageOp)
    expect(usageRes).toEqual({ ok: true })
    expect(postMock).toHaveBeenLastCalledWith(
      '/delivery/executions/agex_test_1/usage',
      usageOp.body,
      expect.anything()
    )

    // limits
    const limitsOp: QueuedOp = {
      key: 'limits:host_1:1762689600',
      executionId: 'agex_test_1',
      kind: 'limits',
      body: { snapshots: [] },
      createdAt: 1000,
      attempts: 0,
      nextAttemptAt: 1000,
    }
    const limitsRes = await api.deliver(limitsOp)
    expect(limitsRes).toEqual({ ok: true })
    expect(postMock).toHaveBeenLastCalledWith(
      '/delivery/limit-snapshots',
      limitsOp.body,
      expect.anything()
    )
  })
})
