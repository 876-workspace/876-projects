import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computeAccountRef } from '@876/projects/agent-daemon'
import { readGrokIdentity, rememberGrokIdentity } from './account-state.js'
import { grokAuthStamp } from './accounts.js'
import {
  readHarnessUsage,
  spawnRunner,
  type RunCommand,
  type UsageSubject,
} from './usage-collector.js'

const fixture = (name: string) =>
  readFile(new URL(`./__fixtures__/usage/${name}`, import.meta.url), 'utf8')

describe('turn-free usage readers', () => {
  let home: string
  let deps: Parameters<typeof readHarnessUsage>[1]
  let subject: UsageSubject
  const output = (stdout: string, exitCode = 0) => ({
    exitCode,
    stdout,
    stderr: '',
    timedOut: false,
  })
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), '876-usage-reader-test-'))
    deps = {
      host: {
        homeDir: home,
        pathDirs: [],
        platform: 'linux',
        pathSeparator: ':',
      },
      run: vi.fn<RunCommand>(async () => output('')),
      now: 1000,
    }
    subject = {
      harness: 'agy',
      accountRef: 'agy2',
      model: 'claude-opus-5-5',
      env: { HOME: '/synthetic/account' },
    }
  })
  afterEach(async () => {
    await rm(home, { recursive: true, force: true })
  })

  it('uses the captured Claude status output and calls only the local usage command', async () => {
    const claude = {
      ...subject,
      harness: 'claude',
      env: { CLAUDE_CONFIG_DIR: '/account2' },
    }
    vi.mocked(deps.run).mockResolvedValue(output(await fixture('claude.txt')))
    expect(await readHarnessUsage(claude, deps)).toEqual({
      status: 'read',
      rows: [
        expect.objectContaining({
          windowKind: 'five_hour',
          usedPercent: 0,
          resetsAt: null,
          state: 'available',
        }),
        expect.objectContaining({
          windowKind: 'weekly',
          usedPercent: 100,
          state: 'exhausted',
        }),
      ],
    })
    expect(deps.run).toHaveBeenCalledExactlyOnceWith(
      ['claude', '-p', '/usage', '--output-format', 'json'],
      { env: claude.env, timeoutMs: 30_000, signal: undefined }
    )
  })

  it('reads the exhausted Claude session and available weekly window from JSON', async () => {
    const now = Date.parse('2026-12-20T03:00:00Z') / 1000
    vi.mocked(deps.run).mockResolvedValue({
      ...output(
        JSON.stringify({
          result:
            'Current session: 100% used · resets Dec 20, 5:30am (UTC)\nCurrent week (all models): 32% used · resets Dec 23, 3pm (UTC)',
        })
      ),
      stderr:
        'Warning: this sign-in ends in 5 days. Run claude auth login before then.',
    })
    expect(
      await readHarnessUsage(
        { ...subject, harness: 'claude' },
        { ...deps, now }
      )
    ).toEqual({
      status: 'read',
      rows: [
        expect.objectContaining({
          windowKind: 'five_hour',
          usedPercent: 100,
          state: 'exhausted',
          resetsAt: Date.parse('2026-12-20T05:30:00Z') / 1000,
        }),
        expect.objectContaining({
          windowKind: 'weekly',
          usedPercent: 32,
          state: 'available',
          resetsAt: Date.parse('2026-12-23T15:00:00Z') / 1000,
        }),
      ],
    })
    expect(deps.run).toHaveBeenCalledOnce()
  })

  it.each([
    [
      'the subscription report without limit lines',
      async () => ({
        stdout: JSON.stringify({
          result: (await fixture('claude.txt')).replace(
            /^\s*Current (?:session|week).*$/gm,
            ''
          ),
        }),
        stderr: '',
      }),
    ],
    [
      'the ended-subscription notice',
      () => ({
        stdout: JSON.stringify({
          result:
            "Claude Code can't use your Claude subscription, usually because your plan has ended or a payment is past due",
        }),
        stderr: '',
      }),
    ],
    [
      'the ended-subscription notice on stderr',
      () => ({
        stdout: JSON.stringify({ result: '' }),
        stderr:
          "Claude Code can't use your Claude subscription, usually because your plan has ended or a payment is past due",
      }),
    ],
  ])('reads %s as no limits', async (_label, report) => {
    const { stdout, stderr } = await report()
    vi.mocked(deps.run).mockResolvedValue({ ...output(stdout), stderr })
    expect(
      await readHarnessUsage({ ...subject, harness: 'claude' }, deps)
    ).toEqual({
      status: 'read',
      rows: [],
      message: 'The provider reported no limits',
    })
    expect(deps.run).toHaveBeenCalledOnce()
  })

  it('fails a Claude response that is not a usage report', async () => {
    vi.mocked(deps.run)
      .mockResolvedValueOnce(output(JSON.stringify({ result: 'Hello there' })))
      .mockResolvedValueOnce(output('{"loggedIn":true}'))
    expect(
      await readHarnessUsage({ ...subject, harness: 'claude' }, deps)
    ).toMatchObject({
      status: 'failed',
      message:
        'Claude returned no usage limits. Run /usage in Claude Code for this account.',
    })
    expect(deps.run).toHaveBeenCalledTimes(2)
  })

  it('preserves the cause of a status command spawn failure', async () => {
    const run = spawnRunner(deps.host)
    const result = await readHarnessUsage(
      { ...subject, harness: 'claude' },
      {
        ...deps,
        run: (command, options) =>
          run([join(home, 'missing-claude'), ...command.slice(1)], options),
      }
    )
    expect(result).toEqual({
      status: 'failed',
      message: expect.stringContaining('ENOENT'),
    })
  })

  it('records a rate limit on the read itself, with the retry time the provider gave', async () => {
    vi.mocked(deps.run).mockResolvedValue(
      output(
        'API Error: HTTP 429 Too Many Requests. Retry after 120 seconds.',
        1
      )
    )
    expect(
      await readHarnessUsage({ ...subject, harness: 'claude' }, deps)
    ).toEqual({
      status: 'rate-limited',
      retryAt: 1120,
      message:
        'API Error: HTTP 429 Too Many Requests. Retry after 120 seconds.',
    })
    vi.mocked(deps.run).mockResolvedValue(
      output('{"id":2,"error":{"message":"rate limited"}}', 1)
    )
    expect(
      await readHarnessUsage({ ...subject, harness: 'codex' }, deps)
    ).toEqual({
      status: 'rate-limited',
      retryAt: null,
      message: 'rate limited',
    })
  })

  it('keeps explicit quota error evidence without inventing a percentage', async () => {
    vi.mocked(deps.run).mockResolvedValue(
      output(
        '{"type":"AGY_ERROR","message":"RESOURCE_EXHAUSTED (code 429): Individual quota reached. Resets in 20h48m"}',
        3
      )
    )
    expect(await readHarnessUsage(subject, deps)).toEqual({
      status: 'failed',
      message: expect.stringContaining('RESOURCE_EXHAUSTED'),
      rows: [
        expect.objectContaining({
          windowKind: 'unknown',
          windowMinutes: null,
          provenance: 'error',
          usedPercent: null,
          resetsAt: 1000 + 20 * 3600 + 48 * 60,
        }),
      ],
    })
    expect(deps.run).toHaveBeenCalledTimes(1)
  })

  it('fails closed when the provider responds with a model answer instead of a quota view', async () => {
    vi.mocked(deps.run).mockResolvedValue(
      output('{"usage":{"input_tokens":20,"output_tokens":1}}')
    )
    expect(await readHarnessUsage(subject, deps)).toEqual({
      status: 'failed',
      message:
        'No usage limits were found. Check the account in the provider CLI and retry.',
    })
    expect(deps.run).toHaveBeenCalledTimes(1)
  })

  it('distinguishes a signed-out account from a collector failure', async () => {
    vi.mocked(deps.run).mockResolvedValue(
      output('Not logged in. Please run /login', 1)
    )
    expect(
      await readHarnessUsage({ ...subject, harness: 'claude' }, deps)
    ).toEqual({ status: 'auth-required' })
    expect(deps.run).toHaveBeenCalledTimes(1)
  })

  it('treats a valid empty agy result as a complete reading', async () => {
    vi.mocked(deps.run).mockResolvedValue(
      output('{"command":{"data":{"groups":[]}}}')
    )
    expect(await readHarnessUsage(subject, deps)).toEqual({
      status: 'read',
      rows: [],
    })
    expect(deps.run).toHaveBeenCalledTimes(1)
  })

  it('discards output from a timed-out collector', async () => {
    vi.mocked(deps.run).mockResolvedValue({
      ...output(await fixture('agy.json')),
      timedOut: true,
    })
    expect(await readHarnessUsage(subject, deps)).toEqual({
      status: 'failed',
      message: 'The reader did not finish within 30s',
    })
    expect(deps.run).toHaveBeenCalledTimes(1)
  })

  it('reads a reader stuck at a sign-in prompt as signed out', async () => {
    vi.mocked(deps.run).mockResolvedValue({
      exitCode: null,
      stdout:
        'Authentication required. Please visit the URL to log in:\n  https://accounts.google.com/o/oauth2/auth?code_challenge=x',
      stderr: '',
      timedOut: true,
    })
    expect(await readHarnessUsage(subject, deps)).toEqual({
      status: 'auth-required',
    })
  })

  it('reads a signed-out claude that prints a cost summary as signed out', async () => {
    vi.mocked(deps.run)
      .mockResolvedValueOnce(
        output('Estimated cost: $0.0000\nTotal duration (API): 0s')
      )
      .mockResolvedValueOnce(
        output('{\n  "loggedIn": false,\n  "authMethod": "none"\n}')
      )
    expect(
      await readHarnessUsage({ ...subject, harness: 'claude' }, deps)
    ).toEqual({ status: 'auth-required' })
    expect(vi.mocked(deps.run).mock.calls[1]?.[0]).toEqual([
      'claude',
      'auth',
      'status',
    ])
  })

  it('keeps the reason of a failed read to one redacted line of at most 200 characters', async () => {
    vi.mocked(deps.run).mockResolvedValue({
      exitCode: 2,
      stdout: '',
      timedOut: false,
      stderr: `boom Bearer sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789 see https://example.com/a?token=secret ${'x'.repeat(400)}`,
    })
    const result = await readHarnessUsage(
      { ...subject, harness: 'claude' },
      deps
    )
    expect(result).toMatchObject({ status: 'failed' })
    const message = (result as { message: string }).message
    expect(message.length).toBeLessThanOrEqual(200)
    expect(message).toContain('boom')
    expect(message).not.toMatch(/sk-ant|token=secret|\n/)
  })

  it('uses only the status RPC when Codex has a failed read', async () => {
    vi.mocked(deps.run).mockResolvedValue(
      output('{"id":2,"error":{"message":"Server unavailable"}}')
    )
    expect(
      await readHarnessUsage({ ...subject, harness: 'codex' }, deps)
    ).toEqual({
      status: 'failed',
      message: expect.stringContaining('Server unavailable'),
    })
    expect(deps.run).toHaveBeenCalledTimes(1)
  })

  it.each(['opencode', 'cline', 'api', 'openrouter'])(
    'runs no command for an unsupported %s installation',
    async (harness) => {
      expect(await readHarnessUsage({ ...subject, harness }, deps)).toEqual({
        status: 'unsupported',
      })
      expect(deps.run).not.toHaveBeenCalled()
    }
  )
  it('reads Codex rate limits through the turn-free app-server RPC with open windows', async () => {
    vi.mocked(deps.run).mockResolvedValue(output(await fixture('codex.jsonl')))
    const result = await readHarnessUsage(
      { ...subject, harness: 'codex' },
      deps
    )
    if (result.status !== 'read') throw new Error('Expected quota windows')
    expect(
      result.rows.map((row) => [
        row.windowKind,
        row.state,
        row.provenance,
        row.rawId,
      ])
    ).toEqual([
      ['90m', 'available', 'reported', 'codex_main'],
      ['weekly', 'exhausted', 'reported', 'codex_main'],
    ])
    expect(deps.run).toHaveBeenCalledWith(
      ['codex', 'app-server', '--listen', 'stdio://'],
      expect.objectContaining({
        stdin: expect.stringContaining('account/rateLimits/read'),
      })
    )
    expect(deps.run).toHaveBeenCalledTimes(1)
  })

  it('strips host Claude nesting variables and preserves answered RPC output even if the child ignores SIGTERM', async () => {
    vi.stubEnv('CLAUDECODE', '1')
    vi.stubEnv('CLAUDE_CODE_ENTRYPOINT', 'cli')
    try {
      const runner = spawnRunner({
        homeDir: home,
        pathDirs: [],
        platform: process.platform,
        pathSeparator: ':',
      })
      const envCheck = await runner(
        [
          process.execPath,
          '-e',
          'require("node:fs").writeSync(1, JSON.stringify({ cc: process.env.CLAUDECODE ?? null, ep: process.env.CLAUDE_CODE_ENTRYPOINT ?? null }))',
        ],
        { env: {}, timeoutMs: 5000 }
      )
      expect(envCheck.timedOut).toBe(false)
      expect(envCheck.exitCode, envCheck.stderr).toBe(0)
      expect(JSON.parse(envCheck.stdout)).toEqual({ cc: null, ep: null })

      const rpcScript = `
        const { createReadStream, writeSync } = require('node:fs')
        const reply = (value) => writeSync(1, JSON.stringify(value) + '\\n')
        process.on('SIGTERM', () => {})
        let buf = ''
        createReadStream(undefined, { fd: 0, autoClose: false }).on('data', (chunk) => {
          buf += chunk
          const lines = buf.split('\\n')
          buf = lines.pop()
          for (const line of lines) {
            if (!line.trim()) continue
            const msg = JSON.parse(line)
            if (msg.id === 1) reply({ id: 1, result: {} })
            if (msg.id === 2) reply({ id: 2, result: { rateLimits: { primary: { usedPercent: 10, windowDurationMins: 300, resetsAt: 5000 } } } })
          }
        })
        setInterval(() => {}, 1000)
      `
      const rpcRes = await runner([process.execPath, '-e', rpcScript], {
        env: {},
        timeoutMs: 2500,
        stdin:
          [
            JSON.stringify({ id: 1, method: 'initialize', params: {} }),
            JSON.stringify({ method: 'initialized', params: {} }),
            JSON.stringify({
              id: 2,
              method: 'account/rateLimits/read',
              params: {},
            }),
          ].join('\n') + '\n',
      })
      expect(rpcRes.timedOut).toBe(false)
      expect(rpcRes.exitCode).toBe(0)
      expect(rpcRes.stdout).toContain('"usedPercent":10')
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('parses the verified agy local /usage output and omits the disabled window', async () => {
    vi.mocked(deps.run).mockResolvedValue(output(await fixture('agy.json')))
    expect(await readHarnessUsage(subject, deps)).toEqual({
      status: 'read',
      rows: [
        expect.objectContaining({
          accountRef: 'agy2',
          bucket: 'claude',
          windowKind: 'weekly',
          usedPercent: 100,
          state: 'exhausted',
          provenance: 'reported',
        }),
      ],
    })
    expect(deps.run).toHaveBeenCalledExactlyOnceWith(
      ['agy', '-p', '/usage', '--output-format', 'json'],
      { env: subject.env, timeoutMs: 30_000, signal: undefined }
    )
  })

  it('reads openrouter key/credits windows when apiKeyEnv is configured and never spends a probe', async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const target = String(url)
      if (target.endsWith('/key')) {
        return new Response(
          JSON.stringify({
            data: {
              limit: 100,
              limit_remaining: 25,
              usage: 75,
              limit_reset: 'monthly',
            },
          }),
          { status: 200 }
        )
      }
      return new Response(
        JSON.stringify({ data: { total_credits: 50, total_usage: 12.5 } }),
        { status: 200 }
      )
    })
    const rows = await readHarnessUsage(
      {
        harness: 'openrouter',
        accountRef: 'or-ref-1',
        model: 'anthropic/claude-sonnet-4',
        apiKeyEnv: 'SYNTH_OR_KEY',
        env: { SYNTH_OR_KEY: 'sk-or-synthetic-unused-0000' },
      },
      { ...deps, now: 1000, machineId: 'm_1', fetch: fetchMock as typeof fetch }
    )
    expect(rows).toEqual({
      status: 'read',
      complete: false,
      rows: [
        expect.objectContaining({
          harnessKey: 'openrouter',
          accountRef: 'or-ref-1',
          windowKind: 'monthly',
          unit: 'usd',
          used: 75,
          limit: 100,
          usedPercent: 75,
          provenance: 'reader',
        }),
        expect.objectContaining({
          harnessKey: 'openrouter',
          accountRef: 'or-ref-1',
          windowKind: 'credits',
          unit: 'usd',
          used: 12.5,
          limit: 50,
          usedPercent: 25,
          provenance: 'reader',
        }),
      ],
    })
    expect(deps.run).not.toHaveBeenCalled()
  })

  it('reads gateway credits for a codex subject without using the app-server', async () => {
    const observedAt = Math.floor(Date.parse('2026-12-19T15:00:00Z') / 1000)
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            total_used: '0.04',
            token_pass: {
              granted: '5',
              remaining: '4.96',
              resets_at: '2026-12-19T21:00:00Z',
              window: {
                limit: '1',
                used: '0.04',
                resets_at: '2026-12-19T23:00:00Z',
              },
            },
          }),
          { status: 200 }
        )
    )
    const result = await readHarnessUsage(
      {
        harness: 'codex',
        accountRef: 'deepseek',
        model: '',
        usageSource: 'vercel-ai-gateway',
        apiKeyEnv: 'SYNTH_AI_GATEWAY_KEY',
        env: { SYNTH_AI_GATEWAY_KEY: 'synthetic' },
      },
      { ...deps, now: observedAt, fetch: fetchMock as typeof fetch }
    )
    expect(result).toMatchObject({
      status: 'read',
      detectedPlan: {
        label: 'Token Pass',
        source: 'vercel-gateway',
      },
      rows: [
        // The response gave no started_at, so the window length is unknown, not guessed.
        expect.objectContaining({
          rawId: 'vercel-gateway:window',
          windowKind: 'unknown',
          windowMinutes: null,
        }),
        expect.objectContaining({
          rawId: 'vercel-gateway:pass',
          windowKind: 'monthly',
        }),
        expect.objectContaining({
          rawId: 'vercel-gateway:total',
          windowKind: 'total_used',
        }),
      ],
    })
    expect(deps.run).not.toHaveBeenCalled()
  })

  it('labels a gateway account without a pass "AI Gateway credits" and reads its balance without error', async () => {
    const subject = {
      harness: 'codex',
      accountRef: 'credits-only',
      model: '',
      usageSource: 'vercel-ai-gateway' as const,
      apiKeyEnv: 'SYNTH_AI_GATEWAY_KEY',
      env: { SYNTH_AI_GATEWAY_KEY: 'synthetic' },
    }
    for (const body of [
      { balance: '7.5', total_used: '2.5' },
      { balance: '7.5', total_used: '2.5', token_pass: null },
    ]) {
      const result = await readHarnessUsage(subject, {
        ...deps,
        now: 1000,
        fetch: vi.fn(
          async () => new Response(JSON.stringify(body), { status: 200 })
        ) as typeof fetch,
      })
      expect(result).toMatchObject({
        status: 'read',
        detectedPlan: { label: 'AI Gateway credits', source: 'vercel-gateway' },
        rows: [
          expect.objectContaining({
            rawId: 'vercel-gateway:balance',
            limit: 7.5,
          }),
          expect.objectContaining({ rawId: 'vercel-gateway:total', used: 2.5 }),
        ],
      })
    }
  })

  it('returns auth-required for a gateway subject with a missing key or 401', async () => {
    const subject = {
      harness: 'codex',
      accountRef: 'deepseek',
      model: '',
      usageSource: 'vercel-ai-gateway' as const,
      apiKeyEnv: 'SYNTH_AI_GATEWAY_KEY',
      env: {},
    }
    const fetchMock = vi.fn(
      async () => new Response('unauthorized', { status: 401 })
    )
    expect(
      await readHarnessUsage(subject, {
        ...deps,
        fetch: fetchMock as typeof fetch,
      })
    ).toEqual({ status: 'auth-required' })
    expect(fetchMock).not.toHaveBeenCalled()

    expect(
      await readHarnessUsage(
        { ...subject, env: { SYNTH_AI_GATEWAY_KEY: 'synthetic' } },
        { ...deps, fetch: fetchMock as typeof fetch }
      )
    ).toEqual({ status: 'auth-required' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(deps.run).not.toHaveBeenCalled()
  })

  it('labels any pass Token Pass and ignores a declared tier or plan', async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      if (String(url).endsWith('/credits')) {
        return new Response(
          JSON.stringify({
            total_used: '0.04',
            token_pass: {
              granted: '200',
              remaining: '199.96',
              tier: 'token_pass_plus',
              window: { limit: '40', used: '0.04' },
            },
          }),
          { status: 200 }
        )
      }
      return new Response('forbidden', { status: 403 })
    })
    const result = await readHarnessUsage(
      {
        harness: 'codex',
        accountRef: 'deepseek',
        model: '',
        usageSource: 'vercel-ai-gateway',
        apiKeyEnv: 'SYNTH_AI_GATEWAY_KEY',
        env: { SYNTH_AI_GATEWAY_KEY: 'synthetic' },
      },
      { ...deps, fetch: fetchMock as typeof fetch }
    )
    expect(result).toMatchObject({
      status: 'read',
      detectedPlan: { label: 'Token Pass', source: 'vercel-gateway' },
      rows: [
        expect.objectContaining({
          rawId: 'vercel-gateway:window',
          windowKind: 'five_hour',
          windowMinutes: 300,
        }),
        expect.anything(),
        expect.anything(),
      ],
    })
  })

  it('returns detectedPlan for Codex rateLimits planType and Antigravity tier, omitting unknown values', async () => {
    vi.mocked(deps.run).mockResolvedValueOnce(
      output(
        JSON.stringify({
          id: 2,
          result: {
            rateLimits: {
              limitId: 'codex_main',
              planType: 'plus',
              primary: {
                usedPercent: 10,
                windowDurationMins: 300,
                resetsAt: 3000,
              },
            },
          },
        })
      )
    )
    const codexResult = await readHarnessUsage(
      { ...subject, harness: 'codex' },
      deps
    )
    expect(codexResult).toMatchObject({
      status: 'read',
      detectedPlan: { label: 'plus', source: 'codex-rollout' },
    })

    vi.mocked(deps.run).mockResolvedValueOnce(
      output(
        JSON.stringify({
          command: {
            name: 'usage',
            data: {
              tier: 'Pro',
              groups: [
                {
                  name: 'Gemini models',
                  buckets: [{ window: 'weekly', remaining_fraction: 0.8 }],
                },
              ],
            },
          },
        })
      )
    )
    const agyResult = await readHarnessUsage(subject, deps)
    expect(agyResult).toMatchObject({
      status: 'read',
      detectedPlan: { label: 'pro', source: 'agy-quota' },
    })

    vi.mocked(deps.run).mockResolvedValueOnce(
      output(
        JSON.stringify({
          command: {
            name: 'usage',
            data: {
              tier: 'unknown_internal',
              groups: [
                {
                  name: 'Gemini models',
                  buckets: [{ window: 'weekly', remaining_fraction: 0.8 }],
                },
              ],
            },
          },
        })
      )
    )
    const unknownAgy = await readHarnessUsage(subject, deps)
    expect(unknownAgy).not.toHaveProperty('detectedPlan')
  })

  it('derives the gateway window from a response span rather than a reset guess', async () => {
    const observedAt = Math.floor(Date.parse('2026-12-19T20:00:00Z') / 1000)
    const fetchMock = vi.fn(
      async () =>
        new Response(
          '{"balance":"0","token_pass":{"granted":"5","remaining":"4.9451796392","resets_at":"2027-01-19T08:00:00.000Z","window":{"limit":"1","resets_at":"2026-12-20T00:02:59.423Z","started_at":"2026-12-19T19:02:59.423Z","used":"0.0548203608"}},"total_used":"0.0548203608"}',
          { status: 200 }
        )
    )
    const result = await readHarnessUsage(
      {
        harness: 'codex',
        accountRef: 'deepseek',
        model: '',
        usageSource: 'vercel-ai-gateway',
        apiKeyEnv: 'SYNTH_AI_GATEWAY_KEY',
        env: { SYNTH_AI_GATEWAY_KEY: 'synthetic' },
      },
      { ...deps, now: observedAt, fetch: fetchMock as typeof fetch }
    )
    expect(result).toMatchObject({
      status: 'read',
      rows: expect.arrayContaining([
        expect.objectContaining({
          rawId: 'vercel-gateway:window',
          windowKind: 'five_hour',
          windowMinutes: 300,
        }),
      ]),
    })
    expect(deps.run).not.toHaveBeenCalled()
  })

  const grokBilling = {
    config: {
      creditUsagePercent: 20,
      currentPeriod: {
        type: 'USAGE_PERIOD_TYPE_WEEKLY',
        start: '2026-12-24T17:34:23.407+00:00',
        end: '2026-12-31T17:34:23.407+00:00',
      },
      prepaidBalance: { val: 0 },
    },
    subscription_tier: 'SuperGrok',
  }
  const grokLines = (events: unknown[]) =>
    output(events.map((event) => JSON.stringify(event)).join('\n'))

  it('reads SuperGrok billing after initialize and keeps the principal off the message', async () => {
    const dir = join(home, '.grok')
    await mkdir(join(home, '.876'), { recursive: true })
    await mkdir(dir)
    await writeFile(join(dir, 'auth.json'), '{"signed":true}')
    await writeFile(
      join(home, '.876', 'machine-credential.json'),
      JSON.stringify({
        machineId: 'm1',
        credential: 'cred',
        accountRefSalt: 'salt-grok',
      })
    )
    const principal = '11111111-1111-4111-8111-111111111111'
    vi.mocked(deps.run).mockResolvedValue(
      grokLines([
        { id: 1, result: { protocolVersion: 1 } },
        { method: '_x.ai/mcp/servers_updated', params: {} },
        {
          id: 3,
          result: {
            principalType: 'User',
            principalId: principal,
            email: 'hidden@example.com',
            firstName: 'Hidden',
          },
        },
        { id: 2, result: grokBilling },
      ])
    )
    const result = await readHarnessUsage(
      {
        ...subject,
        harness: 'grok',
        accountRef: 'placeholder',
        env: { GROK_HOME: dir },
      },
      deps
    )
    const ref = computeAccountRef({
      salt: 'salt-grok',
      providerKey: 'xai',
      identity: principal,
    })
    expect(result).toMatchObject({
      status: 'read',
      accountRef: ref,
      detectedPlan: { label: 'SuperGrok', source: 'grok-billing' },
      rows: [
        expect.objectContaining({
          accountRef: ref,
          usedPercent: 20,
          windowKind: 'weekly',
          rawId: 'grok-weekly',
        }),
      ],
    })
    expect(JSON.stringify(result)).not.toContain('hidden@example.com')
    expect(JSON.stringify(result)).not.toContain('Hidden')
    expect(await readGrokIdentity(home, dir)).toMatchObject({ id: principal })
    const stdin = String(vi.mocked(deps.run).mock.calls[0]?.[1]?.stdin)
    const methods = stdin
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line).method)
    expect(methods).toEqual(['initialize', '_x.ai/billing', '_x.ai/auth/info'])
    expect(vi.mocked(deps.run).mock.calls[0]?.[0]).toEqual([
      'grok',
      'agent',
      '--no-leader',
      'stdio',
    ])
  })

  it('skips auth info when the Grok principal is already current', async () => {
    const dir = join(home, '.grok')
    await mkdir(dir)
    await writeFile(join(dir, 'auth.json'), '{"signed":true}')
    const stamp = await grokAuthStamp(dir)
    await rememberGrokIdentity(home, dir, 'principal-1', stamp!)
    vi.mocked(deps.run).mockResolvedValue(
      grokLines([
        { id: 1, result: {} },
        { id: 2, result: grokBilling },
      ])
    )
    const result = await readHarnessUsage(
      {
        ...subject,
        harness: 'grok',
        accountRef: 'already',
        env: { GROK_HOME: dir },
      },
      deps
    )
    expect(result.status).toBe('read')
    expect(result).not.toHaveProperty('accountRef')
    const stdin = String(vi.mocked(deps.run).mock.calls[0]?.[1]?.stdin)
    expect(stdin).not.toContain('auth/info')
  })

  it('reports Grok sign-in, a missing method and a bad billing shape without echoing the answer', async () => {
    vi.mocked(deps.run).mockResolvedValue(
      grokLines([
        { id: 2, error: { message: 'not logged in: hidden@example.com' } },
      ])
    )
    expect(
      await readHarnessUsage({ ...subject, harness: 'grok' }, deps)
    ).toEqual({ status: 'auth-required' })

    vi.mocked(deps.run).mockResolvedValue(
      grokLines([{ id: 2, error: { message: 'method not found' } }])
    )
    expect(
      await readHarnessUsage({ ...subject, harness: 'grok' }, deps)
    ).toEqual({
      status: 'failed',
      message: 'Grok has no billing method',
    })

    vi.mocked(deps.run).mockResolvedValue(
      grokLines([{ id: 2, result: { config: {} } }])
    )
    expect(
      await readHarnessUsage({ ...subject, harness: 'grok' }, deps)
    ).toEqual({
      status: 'failed',
      message: 'The billing response had no usage percent',
    })

    vi.mocked(deps.run).mockResolvedValue({
      exitCode: null,
      stdout: '{"email":"hidden@example.com","firstName":"Hidden"}',
      stderr: 'Hidden',
      timedOut: true,
    })
    const timed = await readHarnessUsage({ ...subject, harness: 'grok' }, deps)
    expect(timed).toEqual({
      status: 'failed',
      message: 'The reader did not finish within 30s',
    })
    expect(JSON.stringify(timed)).not.toContain('hidden@example.com')
  })

  it('waits for every numbered answer even when a later id arrives first', async () => {
    const runner = spawnRunner(deps.host)
    const rpcScript = `
      const { createReadStream, writeSync } = require('node:fs')
      const reply = (value) => writeSync(1, JSON.stringify(value) + '\\n')
      process.on('SIGTERM', () => {})
      let buf = ''
      let rest = []
      createReadStream(undefined, { fd: 0, autoClose: false }).on('data', (chunk) => {
        buf += chunk
        const lines = buf.split('\\n')
        buf = lines.pop()
        for (const line of lines) {
          if (!line.trim()) continue
          const msg = JSON.parse(line)
          if (msg.id === 1) reply({ id: 1, result: {} })
          else if (typeof msg.id === 'number') rest.push(msg.id)
        }
        if (rest.includes(2) && rest.includes(3)) {
          reply({ id: 3, result: { n: 3 } })
          reply({ id: 2, result: { n: 2 } })
          rest = []
        }
      })
      setInterval(() => {}, 1000)
    `
    const rpcRes = await runner([process.execPath, '-e', rpcScript], {
      env: {},
      timeoutMs: 2500,
      stdin:
        [1, 2, 3]
          .map((id) =>
            JSON.stringify({ id, method: id === 1 ? 'initialize' : 'next' })
          )
          .join('\n') + '\n',
    })
    expect(rpcRes.timedOut).toBe(false)
    expect(rpcRes.exitCode).toBe(0)
    const ids = rpcRes.stdout
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line).id)
    expect(ids).toEqual([1, 3, 2])
  })
})
