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
  grokPrincipalId,
  readGrokBilling,
  readOpenRouterUsage,
  readVercelGatewayUsage,
  readVercelGatewayUsageWithLabel,
} from './usage-readers.js'
import * as sessionArtifacts from './session-artifacts.js'

const FIXTURES_DIR = join(__dirname, '__fixtures__', 'usage')

describe('usage-readers', () => {
  it('maps noisy agy usage output to independent Claude/GPT and Gemini buckets', () => {
    const bucket = (name: string, remaining_fraction: number) => ({
      name,
      buckets: [{ window: 'weekly', remaining_fraction }],
    })
    const json = JSON.stringify({
      command: {
        data: {
          groups: [
            bucket('Claude and GPT models', 0),
            bucket('Gemini Flash', 0.5),
            bucket('Gemini Pro Orchestrator', 0.75),
          ],
        },
      },
    })
    expect(
      readAgyUsage(`loading\n${json}\ndone`, {
        accountRef: 'agy2',
        observedAt: 1000,
      })
    ).toEqual([
      expect.objectContaining({
        bucket: 'claude',
        state: 'exhausted',
        usedPercent: 100,
      }),
      expect.objectContaining({
        bucket: 'gemini',
        state: 'available',
        usedPercent: 50,
      }),
      expect.objectContaining({
        bucket: 'gemini',
        state: 'available',
        usedPercent: 25,
      }),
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
    const rows = readAgyUsage(livePayload, {
      accountRef: 'agy-live',
      observedAt: 2000,
    })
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
      readAgyTier(
        JSON.stringify({ command: { name: 'usage', data: { groups: [] } } })
      )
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
    const fetchMock = vi.fn(
      async () => new Response('unauthorized', { status: 401 })
    )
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

  const LIVE_CREDITS =
    '{"balance":"0","token_pass":{"granted":"5","remaining":"4.9451796392","resets_at":"2027-01-19T08:00:00.000Z","window":{"limit":"1","resets_at":"2026-12-20T00:02:50.423Z","started_at":"2026-12-19T19:02:50.423Z","used":"0.0548203608"}},"total_used":"0.0548203608"}'
  const gatewayRead = (
    body: unknown,
    extra: Partial<Parameters<typeof readVercelGatewayUsage>[0]> = {}
  ) =>
    readVercelGatewayUsage({
      machineId: 'm_1',
      accountRef: 'vercel-ref-1',
      apiKeyEnv: 'SYNTH_KEY',
      env: { SYNTH_KEY: 'synthetic' },
      observedAt: Math.floor(Date.parse('2026-12-19T20:00:00Z') / 1000),
      fetch: vi.fn(
        async () =>
          new Response(typeof body === 'string' ? body : JSON.stringify(body), {
            status: 200,
          })
      ) as typeof fetch,
      ...extra,
    })
  const windowRow = (rows: Awaited<ReturnType<typeof gatewayRead>>) =>
    rows.find((row) => row.rawId === 'vercel-gateway:window')

  it('readVercelGatewayUsage reads the live credits response as four separate rows at full precision', async () => {
    const fakeSecret = 'synthetic-vercel-gateway-key'
    const fetchMock = vi.fn(
      async (url: string | URL | Request, init?: RequestInit) => {
        expect(String(url)).toBe('https://ai-gateway.example.test/v1/credits')
        expect(new Headers(init?.headers).get('authorization')).toBe(
          `Bearer ${fakeSecret}`
        )
        return new Response(LIVE_CREDITS, { status: 200 })
      }
    )

    const rows = await gatewayRead(LIVE_CREDITS, {
      machineId: 'm_vercel_1',
      accountRef: 'vercel-ref-1',
      apiKeyEnv: 'SYNTH_VERCEL_GATEWAY_KEY',
      env: { SYNTH_VERCEL_GATEWAY_KEY: fakeSecret },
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
        usedPercent: 5.48203608,
        state: 'available',
        resetsAt: Math.floor(Date.parse('2026-12-20T00:02:50.423Z') / 1000),
        scope: 'account',
        provenance: 'reader',
      }),
      expect.objectContaining({
        rawId: 'vercel-gateway:pass',
        bucket: 'vercel-gateway:pass',
        windowKind: 'monthly',
        windowMinutes: null,
        unit: 'usd',
        used: 0.0548203608,
        limit: 5,
        state: 'available',
        resetsAt: Math.floor(Date.parse('2027-01-19T08:00:00.000Z') / 1000),
      }),
      expect.objectContaining({
        rawId: 'vercel-gateway:balance',
        bucket: 'vercel-gateway:balance',
        windowKind: 'balance',
        used: null,
        limit: 0,
        usedPercent: null,
        resetsAt: null,
      }),
      expect.objectContaining({
        rawId: 'vercel-gateway:total',
        bucket: 'vercel-gateway:total',
        windowKind: 'total_used',
        used: 0.0548203608,
        limit: null,
        usedPercent: null,
        resetsAt: null,
      }),
    ])
    expect(rows[1]!.usedPercent).toBeCloseTo(1.096407216, 9)
    expect(JSON.stringify(rows)).not.toContain(fakeSecret)
  })

  it('readVercelGatewayUsage names the window from started_at and resets_at alone', async () => {
    const observedAt = Math.floor(Date.parse('2026-12-19T20:00:00Z') / 1000)
    const span = (hours: number) => ({
      token_pass: {
        granted: '5',
        remaining: '4.96',
        window: {
          limit: '1',
          used: '0.04',
          started_at: new Date((observedAt - 3600) * 1000).toISOString(),
          resets_at: new Date(
            (observedAt - 3600 + hours * 3600) * 1000
          ).toISOString(),
        },
      },
    })
    expect(windowRow(await gatewayRead(span(5)))).toMatchObject({
      windowKind: 'five_hour',
      windowMinutes: 300,
    })
    expect(windowRow(await gatewayRead(span(24)))).toMatchObject({
      windowKind: 'daily',
      windowMinutes: 1440,
    })
    expect(windowRow(await gatewayRead(span(4)))).toMatchObject({
      windowKind: 'window_240m',
      windowMinutes: 240,
    })
  })

  it('readVercelGatewayUsage reads an idle Token Pass window as five hours', async () => {
    const idle =
      '{"balance":"0","token_pass":{"granted":"5","remaining":"4.5605278544","resets_at":"2027-01-19T08:00:00.000Z","window":{"limit":"1","resets_at":null,"started_at":null,"used":"0"}},"total_used":"0.4394721456"}'
    const rows = await gatewayRead(idle)
    expect(windowRow(rows)).toMatchObject({
      windowKind: 'five_hour',
      windowMinutes: 300,
      used: 0,
      limit: 1,
      usedPercent: 0,
      resetsAt: null,
      state: 'available',
    })
    expect(
      rows.find((row) => row.rawId === 'vercel-gateway:pass')
    ).toMatchObject({
      used: 0.4394721456,
      limit: 5,
    })
    // Absent times mean the same as null ones.
    expect(
      windowRow(
        await gatewayRead({ token_pass: { window: { limit: '1', used: '0' } } })
      )
    ).toMatchObject({ windowKind: 'five_hour', windowMinutes: 300 })
  })

  it('readVercelGatewayUsage never guesses a window length from one timestamp or an unreadable one', async () => {
    const observedAt = Math.floor(Date.parse('2026-12-19T21:00:00Z') / 1000)
    const iso = (seconds: number) => new Date(seconds * 1000).toISOString()
    for (const window of [
      // Resets in three hours: once read as a five-hour window.
      { limit: '1', used: '0.04', resets_at: iso(observedAt + 3 * 3600) },
      // Resets in twelve hours: once read as a daily window.
      { limit: '1', used: '0.04', resets_at: iso(observedAt + 12 * 3600) },
      { limit: '1', used: '0.04', started_at: iso(observedAt - 3600) },
      // A tier or plan name is no evidence either.
      {
        limit: '1',
        used: '0.04',
        resets_at: iso(observedAt + 3 * 3600),
        tier: 'token_pass',
        duration: 300,
      },
      // A string that does not parse is not the same as no time.
      { limit: '1', used: '0.04', started_at: 'soon', resets_at: 'later' },
      { limit: '1', used: '0.04', started_at: 'soon', resets_at: null },
    ])
      expect(
        windowRow(
          await gatewayRead(
            {
              token_pass: {
                granted: '5',
                remaining: '4.96',
                tier: 'token pass',
                plan: 'standard',
                window,
              },
            },
            { observedAt }
          )
        )
      ).toMatchObject({ windowKind: 'unknown', windowMinutes: null })
    // A span that runs backwards is unknown too.
    expect(
      windowRow(
        await gatewayRead({
          token_pass: {
            window: {
              limit: '1',
              used: '0',
              started_at: iso(observedAt),
              resets_at: iso(observedAt - 60),
            },
          },
        })
      )
    ).toMatchObject({ windowKind: 'unknown', windowMinutes: null })
  })

  it('readVercelGatewayUsage marks a spent window exhausted and a spent allowance exhausted', async () => {
    const rows = await gatewayRead({
      total_used: '5',
      token_pass: {
        granted: '5',
        remaining: '0',
        resets_at: '2027-01-19T08:00:00Z',
        window: {
          limit: '1',
          used: '1',
          started_at: '2026-12-19T19:00:00Z',
          resets_at: '2026-12-20T00:00:00Z',
        },
      },
    })
    expect(windowRow(rows)).toMatchObject({
      used: 1,
      limit: 1,
      usedPercent: 100,
      state: 'exhausted',
    })
    expect(
      rows.find((row) => row.rawId === 'vercel-gateway:pass')
    ).toMatchObject({
      used: 5,
      limit: 5,
      state: 'exhausted',
    })
  })

  it('readVercelGatewayUsage keeps every amount unrounded', async () => {
    const rows = await gatewayRead({
      balance: '1.23456789012',
      total_used: '0.00004',
      token_pass: {
        granted: '5',
        remaining: '4.99996',
        window: {
          limit: '1',
          used: '0.00004',
          started_at: '2026-12-19T19:00:00Z',
          resets_at: '2026-12-20T00:00:00Z',
        },
      },
    })
    expect(windowRow(rows)).toMatchObject({ used: 0.00004, usedPercent: 0.004 })
    expect(
      rows.find((row) => row.rawId === 'vercel-gateway:pass')
    ).toMatchObject({ used: 0.00004, limit: 5 })
    expect(
      rows.find((row) => row.rawId === 'vercel-gateway:balance')
    ).toMatchObject({ limit: 1.23456789012 })
    expect(
      rows.find((row) => row.rawId === 'vercel-gateway:total')
    ).toMatchObject({ used: 0.00004 })
  })

  it('readVercelGatewayUsage reads only the balance rows when token_pass is absent or null', async () => {
    for (const body of [
      { balance: '12.5', total_used: '3.25' },
      { balance: '12.5', total_used: '3.25', token_pass: null },
    ]) {
      const rows = await gatewayRead(body)
      expect(rows.map((row) => row.rawId)).toEqual([
        'vercel-gateway:balance',
        'vercel-gateway:total',
      ])
      expect(rows[0]).toMatchObject({
        windowKind: 'balance',
        limit: 12.5,
        used: null,
        state: 'available',
      })
      expect(rows[1]).toMatchObject({ windowKind: 'total_used', used: 3.25 })
    }
  })

  it('readVercelGatewayUsage skips fetching without a key and returns [] on 401', async () => {
    const fetchMock = vi.fn(
      async () => new Response('unauthorized', { status: 401 })
    )
    const input = {
      machineId: 'm_1',
      accountRef: 'vercel-ref-1',
      apiKeyEnv: 'SYNTH_KEY',
      fetch: fetchMock as typeof fetch,
    }
    expect(await readVercelGatewayUsage({ ...input, env: {} })).toEqual([])
    expect(fetchMock).not.toHaveBeenCalled()
    expect(
      await readVercelGatewayUsage({
        ...input,
        env: { SYNTH_KEY: 'synthetic' },
      })
    ).toEqual([])
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
  describe('readVercelGatewayUsageWithLabel ok', () => {
    const input = {
      machineId: 'm_1',
      accountRef: 'vercel-ref-1',
      apiKeyEnv: 'SYNTH_KEY',
      observedAt: 1000,
    }
    const answer = (
      response: () => Response | Promise<Response>,
      env: Record<string, string> = { SYNTH_KEY: 'synthetic' }
    ) =>
      readVercelGatewayUsageWithLabel({
        ...input,
        env,
        fetch: vi.fn(async () => response()) as typeof fetch,
      })

    it('is true for a parsed response, even one with no rows', async () => {
      expect(
        await answer(() => new Response(LIVE_CREDITS, { status: 200 }))
      ).toMatchObject({ ok: true })
      expect(
        await answer(() => new Response('{}', { status: 200 }))
      ).toMatchObject({ ok: true, rows: [], passLabel: 'AI Gateway credits' })
    })

    it('is false for a missing key, a network error, a non-ok status and a body that is not JSON', async () => {
      expect(await answer(() => new Response(LIVE_CREDITS), {})).toMatchObject({
        ok: false,
        rows: [],
      })
      expect(
        await answer(() => {
          throw new Error('offline')
        })
      ).toMatchObject({ ok: false, rows: [] })
      for (const status of [401, 429, 500])
        expect(
          await answer(() => new Response(LIVE_CREDITS, { status }))
        ).toMatchObject({ ok: false, rows: [] })
      expect(
        await answer(() => new Response('<html>', { status: 200 }))
      ).toMatchObject({ ok: false, rows: [] })
    })
  })

  it('readVercelGatewayUsage leaves a window or pass with a limit and no used amount without a percent', async () => {
    const rows = await gatewayRead({
      token_pass: {
        granted: '5',
        window: {
          limit: '1',
          started_at: '2026-12-19T19:00:00Z',
          resets_at: '2026-12-20T00:00:00Z',
        },
      },
    })
    expect(windowRow(rows)).toMatchObject({
      used: null,
      limit: 1,
      usedPercent: null,
    })
    expect(
      rows.find((row) => row.rawId === 'vercel-gateway:pass')
    ).toMatchObject({ used: null, limit: 5, usedPercent: null })
  })

  it('reads a SuperGrok weekly window and ignores prepaid balance', () => {
    const end = '2026-12-31T17:34:23.407+00:00'
    const parsed = readGrokBilling(
      {
        config: {
          creditUsagePercent: 20,
          currentPeriod: {
            type: 'USAGE_PERIOD_TYPE_WEEKLY',
            start: '2026-12-24T17:34:23.407+00:00',
            end,
          },
          prepaidBalance: { val: 0 },
        },
        subscription_tier: 'SuperGrok',
      },
      { accountRef: 'grok-ref', observedAt: 1000 }
    )
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.plan).toEqual({ label: 'SuperGrok', source: 'grok-billing' })
    expect(parsed.row).toMatchObject({
      harnessKey: 'grok',
      accountRef: 'grok-ref',
      bucket: 'grok',
      windowKind: 'weekly',
      windowMinutes: 10080,
      rawId: 'grok-weekly',
      unit: 'percent',
      used: 20,
      limit: 100,
      usedPercent: 20,
      state: 'available',
      resetsAt: Math.floor(Date.parse(end) / 1000),
    })
    expect(JSON.stringify(parsed.row)).not.toContain('prepaid')
  })

  it('fails a Grok billing answer that has no usage percent', () => {
    expect(
      readGrokBilling({ config: {} }, { accountRef: 'g', observedAt: 1 })
    ).toEqual({
      ok: false,
      message: 'The billing response had no usage percent',
    })
    expect(readGrokBilling(null, { accountRef: 'g', observedAt: 1 }).ok).toBe(
      false
    )
  })

  it('marks a full Grok window exhausted and times any other period from its dates', () => {
    const spent = readGrokBilling(
      {
        config: {
          creditUsagePercent: 100,
          currentPeriod: {
            type: 'USAGE_PERIOD_TYPE_WEEKLY',
            end: '2026-12-31T00:00:00Z',
          },
        },
        subscription_tier: 'nope tier',
      },
      { accountRef: 'g', observedAt: 1 }
    )
    expect(spent.ok && spent.row.state).toBe('exhausted')
    expect(spent.ok && spent.plan).toBeNull()
    const start = '2026-12-01T00:00:00Z'
    const end = '2026-12-03T00:00:00Z'
    const other = readGrokBilling(
      {
        config: {
          creditUsagePercent: 4,
          currentPeriod: { type: 'USAGE_PERIOD_TYPE_CUSTOM', start, end },
        },
      },
      { accountRef: 'g', observedAt: 1 }
    )
    expect(other.ok && other.row).toMatchObject({
      windowKind: '2880m',
      windowMinutes: 2880,
      resetsAt: Math.floor(Date.parse(end) / 1000),
    })
    const unknown = readGrokBilling(
      { config: { creditUsagePercent: 4, currentPeriod: { end } } },
      { accountRef: 'g', observedAt: 1 }
    )
    expect(unknown.ok && unknown.row).toMatchObject({
      windowKind: 'unknown',
      windowMinutes: null,
    })
  })

  it('uses a team id only for a team principal and never an email', () => {
    expect(
      grokPrincipalId({
        principalType: 'Team',
        teamId: 'team-1',
        principalId: 'user-1',
        email: 'hidden@example.com',
      })
    ).toBe('team-1')
    expect(
      grokPrincipalId({
        principalType: 'User',
        principalId: 'user-1',
        email: 'hidden@example.com',
        firstName: 'Hidden',
        profileImageUrl: 'https://example.com/a',
      })
    ).toBe('user-1')
    expect(
      grokPrincipalId({
        principalType: 'User',
        principalId: 'hidden@example.com',
      })
    ).toBeNull()
    expect(grokPrincipalId({ principalId: 'user-1' })).toBe('user-1')
  })
})
