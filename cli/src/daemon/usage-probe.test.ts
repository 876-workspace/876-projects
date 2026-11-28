import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UsageLedger } from './usage-ledger.js'
import { ProbeBudget, localProbeLock, probeBucket, readHarnessUsage, spawnRunner, type ProbeDeps, type UsageSubject } from './usage-probe.js'

describe('usage readers and budgeted probes', () => {
  let home: string
  let deps: ProbeDeps
  let subject: UsageSubject
  beforeEach(async () => {
    vi.clearAllMocks()
    home = await mkdtemp(join(tmpdir(), '876-probe-test-'))
    deps = {
      host: { homeDir: home, pathDirs: [], platform: 'linux', pathSeparator: ':' },
      run: vi.fn(async () => ({ exitCode: 0, stdout: '{"usage":{"input_tokens":20,"output_tokens":1}}', stderr: '', timedOut: false })),
      ledger: new UsageLedger({ homeDir: home }), budget: new ProbeBudget(join(home, 'budget.json')),
      lock: localProbeLock(home), now: () => 1000, onTokens: vi.fn(),
    }
    subject = { harness: 'agy', accountRef: 'agy2', model: 'claude-opus-5-5', env: { HOME: '/synthetic/account' } }
  })
  afterEach(async () => { await rm(home, { recursive: true, force: true }) })

  it('probes the cheapest bucket model with model flags before -p and records probe tokens', async () => {
    expect(await probeBucket(subject, 'claude', deps)).toMatchObject({ kind: 'available' })
    expect(deps.run).toHaveBeenCalledWith(['agy', '--model', 'claude-sonnet-5-5-low', '-p', 'reply ok', '--print-timeout', '60s', '--output-format', 'json'], { env: subject.env, timeoutMs: 90000 })
    expect(deps.onTokens).toHaveBeenCalledWith({ harnessKey: 'agy', rawModel: 'claude-sonnet-5-5-low', inputTokens: 20, outputTokens: 1, reasoningTokens: 0 })
    expect((await deps.ledger.read()).map((row) => [row.windowKind, row.state, row.provenance])).toEqual([['five_hour', 'available', 'probed'], ['weekly', 'available', 'probed']])
    expect(await probeBucket(subject, 'claude', deps)).toEqual({ kind: 'budget-spent' })
    expect(deps.run).toHaveBeenCalledTimes(1)
  })

  it('infers the weekly window from a quota reset and records no fake percentage', async () => {
    vi.mocked(deps.run).mockResolvedValue({ exitCode: 3, stdout: '{"type":"AGY_ERROR","message":"RESOURCE_EXHAUSTED (code 429): Individual quota reached. Resets in 20h48m"}', stderr: '', timedOut: false })
    expect(await probeBucket(subject, 'claude', deps)).toMatchObject({ kind: 'exhausted' })
    expect(await deps.ledger.read()).toEqual([expect.objectContaining({ windowKind: 'weekly', windowMinutes: null, provenance: 'probed', usedPercent: null, resetsAt: 1000 + 20 * 3600 + 48 * 60 })])
  })

  it('enforces 12 probes per account per day across buckets and persists the budget', async () => {
    for (let i = 0; i < 12; i++) await deps.budget.spend('agy:agy2', `bucket-${i}`, 1000)
    expect(await new ProbeBudget(join(home, 'budget.json')).allows('agy:agy2', 'another', 1001)).toBe(false)
    expect(await deps.budget.allows('agy:agy3', 'another', 1001)).toBe(true)
    expect(await deps.budget.allows('agy:agy2', 'another', 87401)).toBe(true)
  })

  it('honors the shared daily fencing counter across machines', async () => {
    const release = vi.fn(async () => {})
    deps.lock = { acquire: vi.fn(async (scope) => ({ release, fencingToken: scope.startsWith('probe-budget:') ? '13' : '1' })) }
    expect(await probeBucket(subject, 'claude', deps)).toEqual({ kind: 'budget-spent' })
    expect(deps.run).not.toHaveBeenCalled()
    expect(release).toHaveBeenCalledTimes(2)
  })

  it('reclaims an expired local lock and prevents its former owner from releasing a successor', async () => {
    let now = 1000
    const lock = localProbeLock(home, () => now)
    const first = await lock.acquire('probe:agy:agy2:claude', 120000)
    expect(first).not.toBeNull()
    expect(await lock.acquire('probe:agy:agy2:claude', 120000)).toBeNull()
    now += 120001
    const second = await lock.acquire('probe:agy:agy2:claude', 120000)
    expect(second).not.toBeNull()
    await first!.release()
    expect(await lock.acquire('probe:agy:agy2:claude', 120000)).toBeNull()
    await second!.release()
    const third = await lock.acquire('probe:agy:agy2:claude', 120000)
    expect(third).not.toBeNull()
    await third!.release()
  })

  it('waits at most 30 seconds for another machine and does not run a second probe', async () => {
    deps.lock = { acquire: vi.fn(async () => null) }
    deps.sleep = vi.fn(async () => {})
    expect(await probeBucket(subject, 'claude', deps)).toEqual({ kind: 'failed', evidence: 'another machine is probing this bucket' })
    expect(deps.sleep).toHaveBeenCalledTimes(15)
    expect(deps.run).not.toHaveBeenCalled()
    expect(deps.lock.acquire).toHaveBeenCalledWith('probe:agy:agy2:claude', 120000)
  })

  it('uses a shared result without a model turn and releases its lock after failure', async () => {
    const release = vi.fn(async () => {})
    deps.lock = { acquire: async () => ({ release }) }
    vi.mocked(deps.run).mockRejectedValue(new Error('offline'))
    await expect(probeBucket(subject, 'claude', deps)).rejects.toThrow('offline')
    expect(release).toHaveBeenCalledTimes(2)
  })

  it.each(['opencode', 'cline', 'api', 'codex'])('never probes %s', async (harness) => {
    expect(await probeBucket({ ...subject, harness }, harness, deps)).toEqual({ kind: 'no-probe' })
    expect(deps.run).not.toHaveBeenCalled()
  })

  it('reads Codex rate limits through the turn-free app-server RPC with open windows', async () => {
    vi.mocked(deps.run).mockResolvedValue({ exitCode: 0, stdout: JSON.stringify({ id: 2, result: { rateLimits: { limitId: 'codex_main', primary: { usedPercent: 20, windowDurationMins: 90, resetsAt: 3000 }, secondary: { usedPercent: 100, windowDurationMins: 10080, resetsAt: 5000 } } } }), stderr: '', timedOut: false })
    const rows = await readHarnessUsage({ ...subject, harness: 'codex' }, { ...deps, now: 1000 })
    if (!Array.isArray(rows)) throw new Error('Expected quota windows')
    expect(rows.map((row) => [row.windowKind, row.state, row.provenance, row.rawId])).toEqual([
      ['90m', 'available', 'reported', 'codex_main'],
      ['weekly', 'exhausted', 'reported', 'codex_main'],
    ])
    expect(deps.run).toHaveBeenCalledWith(['codex', 'app-server', '--listen', 'stdio://'], expect.objectContaining({ stdin: expect.stringContaining('account/rateLimits/read') }))
    expect(deps.run).toHaveBeenCalledTimes(1)
  })

  it('strips host Claude nesting variables and preserves answered RPC output even if the child ignores SIGTERM', async () => {
    vi.stubEnv('CLAUDECODE', '1')
    vi.stubEnv('CLAUDE_CODE_ENTRYPOINT', 'cli')
    try {
      const runner = spawnRunner({ homeDir: home, pathDirs: [], platform: process.platform, pathSeparator: ':' })
      const envCheck = await runner(
        [process.execPath, '-e', 'console.log(JSON.stringify({ cc: process.env.CLAUDECODE ?? null, ep: process.env.CLAUDE_CODE_ENTRYPOINT ?? null }))'],
        { env: {}, timeoutMs: 5000 }
      )
      expect(envCheck.timedOut).toBe(false)
      expect(JSON.parse(envCheck.stdout)).toEqual({ cc: null, ep: null })

      const rpcScript = `
        process.on('SIGTERM', () => {})
        let buf = ''
        process.stdin.on('data', (chunk) => {
          buf += chunk
          const lines = buf.split('\\n')
          buf = lines.pop()
          for (const line of lines) {
            if (!line.trim()) continue
            const msg = JSON.parse(line)
            if (msg.id === 1) console.log(JSON.stringify({ id: 1, result: {} }))
            if (msg.id === 2) console.log(JSON.stringify({ id: 2, result: { rateLimits: { primary: { usedPercent: 10, windowDurationMins: 300, resetsAt: 5000 } } } }))
          }
        })
        setInterval(() => {}, 1000)
      `
      const rpcRes = await runner(
        [process.execPath, '-e', rpcScript],
        {
          env: {},
          timeoutMs: 2500,
          stdin: [
            JSON.stringify({ id: 1, method: 'initialize', params: {} }),
            JSON.stringify({ method: 'initialized', params: {} }),
            JSON.stringify({ id: 2, method: 'account/rateLimits/read', params: {} }),
          ].join('\n') + '\n',
        }
      )
      expect(rpcRes.timedOut).toBe(false)
      expect(rpcRes.exitCode).toBe(0)
      expect(rpcRes.stdout).toContain('"usedPercent":10')
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('parses the verified agy local /usage output without spending a probe', async () => {
    vi.mocked(deps.run).mockResolvedValue({ exitCode: 0, stdout: JSON.stringify({ command: { name: 'usage', data: { groups: [{ name: 'Claude and GPT models', buckets: [{ window: 'weekly', remaining_fraction: 0, reset_time: '2026-11-15T19:08:02Z' }, { window: '5h', disabled: true, remaining_fraction: 1 }] }] } }, usage: { input_tokens: 0, output_tokens: 0 } }), stderr: '', timedOut: false })
    const rows = await readHarnessUsage(subject, { ...deps, now: 1000 })
    expect(rows).toEqual([expect.objectContaining({ accountRef: 'agy2', bucket: 'claude', windowKind: 'weekly', usedPercent: 100, state: 'exhausted', provenance: 'reported' })])
    expect(deps.onTokens).not.toHaveBeenCalled()
  })

  it('reads openrouter key/credits windows when apiKeyEnv is configured and never spends a probe', async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const target = String(url)
      if (target.endsWith('/key')) {
        return new Response(JSON.stringify({ data: { limit: 100, limit_remaining: 25, usage: 75, limit_reset: 'monthly' } }), { status: 200 })
      }
      return new Response(JSON.stringify({ data: { total_credits: 50, total_usage: 12.5 } }), { status: 200 })
    })
    const rows = await readHarnessUsage(
      { harness: 'openrouter', accountRef: 'or-ref-1', model: 'anthropic/claude-sonnet-4', apiKeyEnv: 'SYNTH_OR_KEY', env: { SYNTH_OR_KEY: 'sk-or-synthetic-unused-0000' } },
      { ...deps, now: 1000, machineId: 'm_1', fetch: fetchMock as typeof fetch }
    )
    expect(rows).toEqual([
      expect.objectContaining({ harnessKey: 'openrouter', accountRef: 'or-ref-1', windowKind: 'monthly', unit: 'usd', used: 75, limit: 100, usedPercent: 75, provenance: 'reader' }),
      expect.objectContaining({ harnessKey: 'openrouter', accountRef: 'or-ref-1', windowKind: 'credits', unit: 'usd', used: 12.5, limit: 50, usedPercent: 25, provenance: 'reader' }),
    ])
    expect(deps.run).not.toHaveBeenCalled()
  })
})
