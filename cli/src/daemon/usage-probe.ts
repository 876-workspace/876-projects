import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, open, readFile, readdir, rename, rm, stat, unlink, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import { HARNESS_LAUNCH_PROFILES } from '@876/projects/ai-catalog/seed'
import type { LimitConfidence } from '@876/projects/usage-ledger'

import type { HostEnvironment } from '../env.js'
import {
  createBucketMap,
  inferWindowKind,
  type BucketMap,
} from './buckets.js'
import { parseHarnessEnd } from './quota-parsers.js'
import {
  bucketStatus,
  normalizeLedgerRow,
  type LedgerRow,
  type UsageLedger,
} from './usage-ledger.js'
import {
  readAgyUsage,
  readClaudeUsage,
  readCodexRollout,
  readOptionalAccountUsage,
  type T3UsageWindowSource,
} from './usage-readers.js'

export const PROBE_PER_BUCKET_SECONDS = 15 * 60
export const PROBE_PER_ACCOUNT_PER_DAY = 12
export const PROBE_LOCK_TTL_MS = 120_000
export const PROBE_LOCK_WAIT_MS = 30_000
export const PROBE_PROMPT = 'reply ok'

export type RunResult = {
  exitCode: number | null
  stdout: string
  stderr: string
  timedOut: boolean
}
export type RunCommand = (
  command: string[],
  options: { env: Record<string, string>; timeoutMs: number; stdin?: string; signal?: AbortSignal }
) => Promise<RunResult>

/** Runs a harness command to completion; the real one spawns it with the profile's environment. */
export function spawnRunner(host: HostEnvironment): RunCommand {
  return (command, { env, timeoutMs, stdin, signal }) =>
    new Promise((resolve) => {
      const path = [
        ...host.pathDirs,
        ...(process.env.PATH?.split(host.pathSeparator) ?? []),
      ]
        .filter(Boolean)
        .join(host.pathSeparator)
      let stdout = ''
      let stderr = ''
      let settled = false
      let timedOut = false
      const requests = stdin?.trim().split('\n') ?? []
      const rpc = requests.length > 1 && requests[0]?.includes('"initialize"')
      let protocolBuffer = ''
      let rpcAnswered = false
      let child: ReturnType<typeof spawn>
      let killTimer: ReturnType<typeof setTimeout> | undefined
      const done = (exitCode: number | null) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        if (killTimer) clearTimeout(killTimer)
        signal?.removeEventListener('abort', kill)
        resolve({ exitCode, stdout, stderr, timedOut })
      }
      const kill = () => {
        if (!rpcAnswered) timedOut = true
        try {
          child.kill('SIGKILL')
        } catch {
          // already gone
        }
      }
      const timer = setTimeout(kill, timeoutMs)
      timer.unref?.()
      if (signal?.aborted) {
        timedOut = true
        done(null)
        return
      }
      const baseEnv: Record<string, string | undefined> = { ...process.env }
      delete baseEnv.CLAUDECODE
      delete baseEnv.CLAUDE_CODE_ENTRYPOINT
      delete baseEnv.CLAUDE_CODE_SSE_PORT
      try {
        child = spawn(command[0]!, command.slice(1), {
          env: { ...baseEnv, PATH: path, ...env },
          stdio: ['pipe', 'pipe', 'pipe'],
        })
        child.stdin?.on('error', () => {})
        if (rpc) child.stdin?.write(requests[0] + '\n')
        else child.stdin?.end(stdin)
      } catch {
        done(null)
        return
      }
      child.stdout?.on('data', (chunk) => {
        stdout = (stdout + String(chunk)).slice(-200_000)
        if (rpc) {
          protocolBuffer += String(chunk)
          const lines = protocolBuffer.split('\n')
          protocolBuffer = lines.pop() ?? ''
          for (const line of lines) {
            try {
              const event = JSON.parse(line)
              if (event.id === 1 && event.result)
                child.stdin?.write(requests.slice(1).join('\n') + '\n')
              if (event.id === 2) {
                rpcAnswered = true
                clearTimeout(timer)
                child.stdin?.end()
                child.kill('SIGTERM')
                killTimer = setTimeout(() => {
                  try {
                    child.kill('SIGKILL')
                  } catch {
                    // already gone
                  }
                }, 1000)
                killTimer.unref?.()
              }
            } catch {
              // An app-server log line is not a protocol response.
            }
          }
        }
      })
      child.stderr?.on('data', (chunk) => {
        stderr = (stderr + String(chunk)).slice(-20_000)
      })
      child.on('error', () => done(null))
      child.on('close', (code) => done(rpcAnswered ? 0 : code))
      signal?.addEventListener('abort', kill, { once: true })
    })
}

/** The account a usage check or probe is about. */
export type UsageSubject = {
  harness: string
  /** The canonical account reference (or display label before enrollment) the ledger keys the account under. */
  accountRef: string
  /** Optional display label for diagnostics; defaults to `accountRef`. */
  account?: string
  model: string
  env: Record<string, string>
  /** Env variable name holding an API key (never the key itself). */
  apiKeyEnv?: string | null
  /** T3 runtime instance identifier when backed by T3. */
  t3InstanceId?: string | null
  confidence?: LimitConfidence
}

const binaryOf = (harness: string): string =>
  (HARNESS_LAUNCH_PROFILES as Record<string, { binaries: string[] }>)[harness]
    ?.binaries[0] ?? harness

/** The newest Codex rollout is the offline fallback for the turn-free RPC. */
async function newestRollout(home: string): Promise<string | null> {
  let best: { path: string; mtime: number } | null = null
  const walk = async (dir: string, depth: number): Promise<void> => {
    let entries: string[]
    try {
      entries = (await readdir(dir)).sort().reverse()
    } catch {
      return
    }
    for (const name of entries) {
      const path = join(dir, name)
      if (depth < 3) {
        await walk(path, depth + 1)
        if (best) return
      } else if (name.startsWith('rollout-') && name.endsWith('.jsonl')) {
        const mtime = (await stat(path)).mtimeMs
        if (!best || mtime > best.mtime) best = { path, mtime }
      }
    }
  }
  await walk(join(home, 'sessions'), 0)
  return (best as { path: string } | null)?.path ?? null
}

/**
 * A harness's own quota reading, with no model turn: `agy -p "/usage"`,
 * `claude -p /usage`, or the rate limits Codex wrote to its last rollout.
 * Null when the harness has no reader or the reading could not be parsed.
 */
export async function readHarnessUsage(
  subject: UsageSubject,
  deps: {
    host: HostEnvironment
    run: RunCommand
    buckets?: BucketMap
    now: number
    timeoutMs?: number
    signal?: AbortSignal
    machineId?: string
    t3Source?: T3UsageWindowSource
    fetch?: typeof fetch
  }
): Promise<LedgerRow[] | { auth: string } | null> {
  const label = subject.account ?? subject.accountRef
  const confidence = subject.confidence ?? 'high'
  const ctx = {
    accountRef: subject.accountRef,
    buckets: deps.buckets,
    observedAt: deps.now,
    confidence,
  }
  const timeoutMs = deps.timeoutMs ?? 30_000
  const failure = (result: RunResult): LedgerRow[] | { auth: string } | null => {
    const parsed = parseHarnessEnd({
      exitCode: result.exitCode,
      signal: null,
      tail: `${result.stdout}\n${result.stderr}`,
      launch: { harness: subject.harness, account: label, model: subject.model },
      now: deps.now,
      buckets: deps.buckets,
    })
    if (parsed.class === 'auth') return { auth: parsed.evidence }
    if (parsed.class !== 'quota') return null
    return [
      normalizeLedgerRow({
        harnessKey: subject.harness,
        accountRef: subject.accountRef,
        bucket: parsed.bucket!,
        windowKind: parsed.windowKind ?? 'unknown',
        windowMinutes: null,
        scopeModel: null,
        state: 'exhausted',
        provenance: 'error',
        confidence,
        usedPercent: null,
        resetsAt: parsed.resetsAt ?? null,
        observedAt: deps.now,
      }),
    ]
  }
  if (
    (subject.t3InstanceId && deps.t3Source) ||
    (subject.harness === 'openrouter' && subject.apiKeyEnv)
  ) {
    const optional = await readOptionalAccountUsage({
      machineId: deps.machineId ?? 'local',
      accountRef: subject.accountRef,
      harnessKey: subject.harness,
      confidence,
      apiKeyEnv: subject.apiKeyEnv,
      t3InstanceId: subject.t3InstanceId,
      t3Source: deps.t3Source,
      env: { ...process.env, ...subject.env },
      observedAt: deps.now,
      fetch: deps.signal ? (url, init) => (deps.fetch ?? fetch)(url, {
        ...init, signal: init?.signal ? AbortSignal.any([deps.signal!, init.signal]) : deps.signal,
      }) : deps.fetch,
    })
    return optional.length
      ? optional.map(({ observedOnMachineId: _machine, ...row }) => row)
      : null
  }
  if (subject.harness === 'agy') {
    const result = await deps.run(
      [binaryOf('agy'), '-p', '/usage', '--output-format', 'json'],
      { env: subject.env, timeoutMs, signal: deps.signal }
    )
    if (result.timedOut) return null
    if (result.exitCode !== 0) return failure(result)
    const rows = readAgyUsage(result.stdout, ctx)
    return rows.length ? rows : null
  }
  if (subject.harness === 'claude') {
    const result = await deps.run(
      [binaryOf('claude'), '-p', '/usage', '--output-format', 'json'],
      { env: subject.env, timeoutMs, signal: deps.signal }
    )
    if (result.timedOut) return null
    if (result.exitCode !== 0) return failure(result)
    let text = result.stdout
    try {
      const parsed = JSON.parse(result.stdout) as { result?: unknown }
      if (typeof parsed.result === 'string') text = parsed.result
    } catch {
      // plain text output
    }
    const rows = readClaudeUsage(text, ctx)
    return rows.length ? rows : null
  }
  if (subject.harness === 'codex') {
    // OpenAI App Server account/rateLimits/read, verified 2026-11-15:
    // https://learn.chatgpt.com/docs/app-server. This creates no thread or turn.
    const rpc = await deps.run(
      [binaryOf('codex'), 'app-server', '--listen', 'stdio://'],
      {
        env: subject.env,
        timeoutMs,
        signal: deps.signal,
        stdin: [
          { id: 1, method: 'initialize', params: { clientInfo: { name: 'eight76-usage', version: '1' }, capabilities: {} } },
          { method: 'initialized', params: {} },
          { id: 2, method: 'account/rateLimits/read', params: {} },
        ].map((event) => JSON.stringify(event)).join('\n') + '\n',
      }
    )
    if (rpc.timedOut) return null
    for (const line of rpc.stdout.split('\n')) {
      try {
        const event = JSON.parse(line)
        if (event.id !== 2) continue
        const error = event.error?.message
        if (typeof error === 'string' && /authentication required|not logged in|unauthori[sz]ed|sign in/i.test(error))
          return { auth: error }
        if (!event.result?.rateLimits) continue
        const limits = event.result.rateLimits
        const window = (value: Record<string, unknown> | null) => value && ({
          used_percent: value.usedPercent,
          window_minutes: value.windowDurationMins,
          resets_at: value.resetsAt,
        })
        const parsed = readCodexRollout(JSON.stringify({
          timestamp: new Date(deps.now * 1000).toISOString(),
          type: 'event_msg',
          payload: {
            type: 'token_count',
            rate_limits: {
              ...(typeof limits.limitId === 'string' && limits.limitId
                ? { limit_id: limits.limitId }
                : {}),
              primary: window(limits.primary),
              secondary: window(limits.secondary),
            },
          },
        }), {
          sessionId: 'reader', machineId: deps.machineId ?? 'reader', accountRef: subject.accountRef,
          fingerprint: 'reader', buckets: deps.buckets, confidence,
        })
        if (parsed.limits.length)
          return parsed.limits.map(({ observedOnMachineId: _machine, ...row }) => row)
      } catch {
        // A non-protocol line cannot supply a reading.
      }
    }
    const home = subject.env.CODEX_HOME ?? join(subject.env.HOME ?? deps.host.homeDir, '.codex')
    const path = await newestRollout(home)
    if (!path) return null
    const text = (await readFile(path, 'utf8').catch(() => '')).slice(-400_000)
    const observedAt = Math.floor((await stat(path)).mtimeMs / 1000)
    const parsed = readCodexRollout(text, {
      sessionId: 'reader',
      machineId: deps.machineId ?? 'reader',
      accountRef: subject.accountRef,
      fingerprint: 'reader',
      buckets: deps.buckets,
      confidence,
    })
    return parsed.limits.length
      ? parsed.limits.map(({ observedOnMachineId: _machine, ...row }) => ({
          ...row,
          observedAt: Math.min(row.observedAt, observedAt),
        }))
      : null
  }
  return null
}

/** A lock one holder at a time owns; the cross-machine OperationLock client satisfies it. */
export type ProbeLock = {
  acquire(
    scope: string,
    ttlMs: number
  ): Promise<{ release(): Promise<void>; fencingToken?: string } | null>
}

/**
 * A lock on this machine: an exclusive file per scope, taken over once its TTL
 * has passed. The daemon swaps in the shared OperationLock client so two
 * machines never probe one bucket together.
 */
export function localProbeLock(
  homeDir: string,
  now: () => number = Date.now
): ProbeLock {
  return fileProbeLock(join(homeDir, '.876', 'daemon', 'locks'), now)
}

function fileProbeLock(directory: string, now: () => number = Date.now): ProbeLock {
  return {
    async acquire(scope, ttlMs) {
      const path = join(directory, createHash('sha256').update(scope).digest('hex'))
      const file = join(path, 'lease')
      const token = randomUUID()
      const expired = async () => {
        const lease = await readFile(file, 'utf8').catch(() => '')
        const info = await stat(path).catch(() => null)
        const until = Number(lease.split('|')[0]) || (info ? info.mtimeMs + ttlMs : 0)
        return until <= now()
      }
      await mkdir(directory, { recursive: true, mode: 0o700 })
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          await mkdir(path, { mode: 0o700 })
          const value = `${now() + ttlMs}|${token}`
          await writeFile(file, value, { mode: 0o600 })
          return { release: async () => {
            const guard = await open(`${path}.reclaim`, 'wx', 0o600).catch(() => null)
            if (!guard) return
            try {
              if (await readFile(file, 'utf8').catch(() => '') === value)
                await rm(path, { recursive: true, force: true })
            } finally { await guard.close(); await unlink(`${path}.reclaim`).catch(() => undefined) }
          } }
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
          if (!(await expired())) return null
          const reclaim = await open(`${path}.reclaim`, 'wx', 0o600).catch(() => null)
          if (!reclaim) return null
          try { if (await expired()) await rm(path, { recursive: true, force: true }) }
          finally { await reclaim.close(); await unlink(`${path}.reclaim`).catch(() => undefined) }
        }
      }
      return null
    },
  }
}

type BudgetFile = { probes: Array<{ account: string; bucket: string; at: number }> }

/** Probe budget: one per account and bucket per 15 minutes, 12 per account per day. */
export class ProbeBudget {
  private lock: ProbeLock
  constructor(private readonly file: string) {
    this.lock = fileProbeLock(join(dirname(file), 'probe-budget-locks'))
  }

  private async load(): Promise<BudgetFile> {
    try {
      const parsed = JSON.parse(await readFile(this.file, 'utf8')) as BudgetFile
      return { probes: Array.isArray(parsed.probes) ? parsed.probes : [] }
    } catch {
      return { probes: [] }
    }
  }

  async allows(account: string, bucket: string, now: number): Promise<boolean> {
    const { probes } = await this.load()
    const mine = probes.filter((probe) => probe.account === account)
    return (
      !mine.some(
        (probe) =>
          probe.bucket === bucket && now - probe.at < PROBE_PER_BUCKET_SECONDS
      ) &&
      mine.filter((probe) => now - probe.at < 86_400).length <
        PROBE_PER_ACCOUNT_PER_DAY
    )
  }

  async spend(account: string, bucket: string, now: number): Promise<void> {
    const held = await this.lock.acquire('write', 5000)
    if (!held) throw new Error('Probe budget is being updated.')
    try {
    const { probes } = await this.load()
    await mkdir(dirname(this.file), { recursive: true, mode: 0o700 })
    const tmp = `${this.file}.${process.pid}.tmp`
    await writeFile(
      tmp,
      JSON.stringify({
        probes: [
          ...probes.filter((probe) => now - probe.at < 86_400),
          { account, bucket, at: now },
        ],
      }),
      { mode: 0o600 }
    )
    await rename(tmp, this.file)
    } finally { await held.release() }
  }
}

export type ProbeOutcome =
  | { kind: 'available'; rows: LedgerRow[] }
  | { kind: 'exhausted'; rows: LedgerRow[]; evidence: string }
  | { kind: 'auth'; evidence: string }
  | { kind: 'budget-spent' }
  | { kind: 'no-probe' }
  | { kind: 'failed'; evidence: string }
  /** Another machine held the lock; its reading is in the ledger. */
  | { kind: 'shared'; rows: LedgerRow[] }

export type ProbeTokens = {
  harnessKey: string
  rawModel: string
  inputTokens: number
  outputTokens: number
  reasoningTokens: number
}

export type ProbeDeps = {
  host: HostEnvironment
  run: RunCommand
  ledger: UsageLedger
  budget: ProbeBudget
  lock: ProbeLock
  buckets?: BucketMap
  now: () => number
  /** Reports a probe's own tokens so eight76 usage counts them as `source: probe`. */
  onTokens?: (tokens: ProbeTokens) => void | Promise<void>
  sleep?: (ms: number) => Promise<void>
  lockWaitMs?: number
}

const tokensOf = (stdout: string): { input: number; output: number; thinking: number } | null => {
  try {
    const usage = (JSON.parse(stdout) as { usage?: Record<string, unknown> }).usage
    const count = (key: string) =>
      typeof usage?.[key] === 'number' ? (usage[key] as number) : 0
    return usage
      ? {
          input: count('input_tokens'),
          output: count('output_tokens'),
          thinking: count('thinking_tokens'),
        }
      : null
  } catch {
    return null
  }
}

/**
 * A budgeted probe: the cheapest model in the bucket answers `reply ok`. Only a
 * harness with no turn-free reader is probed (today `agy`, when its `/usage`
 * read failed). The answer becomes ledger rows: `available` per window, or the
 * exhausted window read from the error's reset time.
 */
export async function probeBucket(
  subject: UsageSubject,
  bucket: string,
  deps: ProbeDeps
): Promise<ProbeOutcome> {
  const buckets = deps.buckets ?? createBucketMap()
  const row = buckets
    .rows()
    .find((candidate) => candidate.harness === subject.harness && candidate.bucket === bucket)
  if (subject.harness !== 'agy' || !row?.probeModel) return { kind: 'no-probe' }
  const label = subject.account ?? subject.accountRef
  const confidence = subject.confidence ?? 'high'
  const now = deps.now()
  if (!(await deps.budget.allows(`${subject.harness}:${subject.accountRef}`, bucket, now)))
    return { kind: 'budget-spent' }
  const scope = `probe:${subject.harness}:${subject.accountRef}:${bucket}`
  const held = await deps.lock.acquire(scope, PROBE_LOCK_TTL_MS)
  if (!held) {
    // Another machine is probing this bucket: wait for its answer, then read it.
    const sleep = deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)))
    const limit = deps.lockWaitMs ?? PROBE_LOCK_WAIT_MS
    for (let waited = 0; waited < limit; waited += 2000) {
      await sleep(2000)
      const rows = await deps.ledger.read(true)
      const status = bucketStatus(
        rows,
        {
          harnessKey: subject.harness,
          accountRef: subject.accountRef,
          bucket,
          model: subject.model,
        },
        deps.now()
      )
      if (status.state !== 'unknown' && status.observedAt !== null && status.observedAt >= now)
        return { kind: 'shared', rows }
    }
    return { kind: 'failed', evidence: 'another machine is probing this bucket' }
  }
  try {
    if (!(await deps.budget.allows(`${subject.harness}:${subject.accountRef}`, bucket, deps.now()))) return { kind: 'budget-spent' }
    const latest = bucketStatus(await deps.ledger.read(), { harnessKey: subject.harness, accountRef: subject.accountRef, bucket, model: subject.model }, deps.now())
    // Only an exhaustion read since this probe began answers for it; an older one is the reason it runs.
    if (latest.state === 'available') return { kind: 'shared', rows: await deps.ledger.read() }
    const previous = (await deps.ledger.read()).filter((entry) => entry.harnessKey === subject.harness && entry.accountRef === subject.accountRef && entry.bucket === bucket && entry.provenance === 'probed')
    if (previous.some((entry) => now - entry.observedAt < PROBE_PER_BUCKET_SECONDS)) return { kind: 'budget-spent' }
    const day = new Date(now * 1000).toISOString().slice(0, 10)
    const daily = await deps.lock.acquire(`probe-budget:${subject.harness}:${subject.accountRef}:${day}`, PROBE_LOCK_TTL_MS)
    if (!daily) return { kind: 'budget-spent' }
    try {
      // Each daily lease admission advances the shared monotonic counter. A
      // failed probe still consumes its admission, on every machine.
      if (daily.fencingToken && BigInt(daily.fencingToken) > BigInt(PROBE_PER_ACCOUNT_PER_DAY)) return { kind: 'budget-spent' }
      if (!(await deps.budget.allows(`${subject.harness}:${subject.accountRef}`, bucket, now))) return { kind: 'budget-spent' }
      await deps.budget.spend(`${subject.harness}:${subject.accountRef}`, bucket, now)
    } finally { await daily.release() }
    const result = await deps.run(
      [
        binaryOf(subject.harness),
        '--model',
        row.probeModel,
        '-p',
        PROBE_PROMPT,
        '--print-timeout',
        '60s',
        '--output-format',
        'json',
      ],
      { env: subject.env, timeoutMs: 90_000 }
    )
    const tail = `${result.stdout}\n${result.stderr}`.slice(-4000)
    const tokens = tokensOf(result.stdout)
    if (tokens)
      await deps.onTokens?.({
        harnessKey: subject.harness,
        rawModel: row.probeModel,
        inputTokens: tokens.input,
        outputTokens: tokens.output,
        reasoningTokens: tokens.thinking,
      })
    const observedAt = deps.now()
    const parsed = parseHarnessEnd({
      exitCode: result.exitCode,
      signal: result.timedOut ? 'SIGKILL' : null,
      tail,
      launch: { harness: subject.harness, account: label, model: row.probeModel },
      now: observedAt,
      buckets,
    })
    if (parsed.class === 'auth') return { kind: 'auth', evidence: parsed.evidence }
    if (parsed.class === 'model') {
      return {
        kind: 'failed',
        evidence: parsed.evidence || 'model rejected by harness',
      }
    }
    if (parsed.class === 'quota') {
      const windows = buckets.windowsOf(subject.harness, bucket)
      const inferred =
        parsed.resetsAt !== undefined
          ? inferWindowKind(windows, parsed.resetsAt - observedAt)
          : null
      const rows: LedgerRow[] = [
        normalizeLedgerRow({
          harnessKey: subject.harness,
          accountRef: subject.accountRef,
          bucket,
          windowKind: parsed.windowKind ?? inferred?.kind ?? windows.at(-1)?.kind ?? 'weekly',
          windowMinutes: parsed.windowInferred ? null : windows.find((w) => w.kind === parsed.windowKind)?.minutes ?? null,
          scopeModel: null,
          state: 'exhausted',
          provenance: 'probed',
          confidence,
          usedPercent: null,
          resetsAt: parsed.resetsAt ?? null,
          observedAt,
        }),
      ]
      await deps.ledger.record(rows)
      return { kind: 'exhausted', rows, evidence: parsed.evidence }
    }
    if (result.exitCode !== 0)
      return {
        kind: 'failed',
        evidence: tail.split('\n').filter(Boolean).slice(-1)[0] ?? 'the probe failed',
      }
    const rows: LedgerRow[] = buckets.windowsOf(subject.harness, bucket).map((window) => normalizeLedgerRow({
      harnessKey: subject.harness,
      accountRef: subject.accountRef,
      bucket,
      windowKind: window.kind,
      windowMinutes: window.minutes,
      scopeModel: null,
      state: 'available',
      provenance: 'probed',
      confidence,
      usedPercent: null,
      resetsAt: null,
      observedAt,
    }))
    await deps.ledger.record(rows)
    return { kind: 'available', rows }
  } finally {
    await held.release()
  }
}
