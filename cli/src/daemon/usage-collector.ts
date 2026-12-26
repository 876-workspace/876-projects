import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, open, rm, type FileHandle } from 'node:fs/promises'
import { join } from 'node:path'

import { sanitizeActivityText } from '@876/projects/agent-activity'
import { computeAccountRef, daemonPaths } from '@876/projects/agent-daemon'
import { HARNESS_LAUNCH_PROFILES } from '@876/projects/ai-catalog/seed'
import type { LimitConfidence } from '@876/projects/usage-ledger'

import type { HostEnvironment } from '../env.js'
import { readLatestCodexRolloutPlan } from './account-profile.js'
import { readGrokIdentity, rememberGrokIdentity } from './account-state.js'
import { type BucketMap } from './buckets.js'
import { expandConfigLocation, grokAuthStamp } from './accounts.js'
import { readMachineCredential } from './machine-monitor.js'
import type { DetectedPlan } from './plan-label.js'
import { parseQuotaReset } from './quota.js'
import { parseHarnessEnd } from './quota-parsers.js'
import { normalizeLedgerRow, type LedgerRow } from './usage-ledger.js'
import {
  grokPrincipalId,
  readAgyTier,
  readAgyUsage,
  readClaudeUsage,
  isClaudeUsageReport,
  readCodexRollout,
  readGrokBilling,
  readOptionalAccountUsage,
  readVercelGatewayUsageWithLabel,
  type T3UsageWindowSource,
} from './usage-readers.js'

export type RunResult = {
  exitCode: number | null
  stdout: string
  stderr: string
  timedOut: boolean
  spawnError?: string
}
export type RunCommand = (
  command: string[],
  options: {
    env: Record<string, string>
    timeoutMs: number
    stdin?: string
    signal?: AbortSignal
    cwd?: string
  }
) => Promise<RunResult>

type CommandOptions = Parameters<RunCommand>[1]

async function readTail(file: FileHandle, limit: number): Promise<string> {
  const { size } = await file.stat()
  const buffer = Buffer.alloc(Math.min(size, limit))
  const { bytesRead } = await file.read(
    buffer,
    0,
    buffer.length,
    size - buffer.length
  )
  return buffer.toString('utf8', 0, bytesRead)
}

async function runStatusCommand(
  host: HostEnvironment,
  command: string[],
  { signal, timeoutMs, cwd }: CommandOptions,
  env: NodeJS.ProcessEnv
): Promise<RunResult> {
  const runtime = daemonPaths(host.homeDir, process.env).dir
  await mkdir(runtime, { recursive: true, mode: 0o700 })
  const directory = await mkdtemp(join(runtime, 'usage-output-'))
  try {
    // Node's spawned stdio pipes use sockets on Unix. Some sandboxes allow
    // writing regular files but block the runtime's socket type detection.
    const stdout = await open(join(directory, 'stdout'), 'w+', 0o600)
    try {
      const stderr = await open(join(directory, 'stderr'), 'w+', 0o600)
      try {
        const deadline = AbortSignal.timeout(timeoutMs)
        const stop = signal ? AbortSignal.any([signal, deadline]) : deadline
        let exitCode = null
        let spawnError: string | undefined
        if (!stop.aborted) {
          exitCode = await new Promise<number | null>((resolve) => {
            const child = spawn(command[0]!, command.slice(1), {
              env,
              signal: stop,
              killSignal: 'SIGKILL',
              cwd,
              stdio: ['ignore', stdout.fd, stderr.fd],
            })
            child.on('error', (error) => {
              // close follows an abort or failed spawn. Preserve unexpected errors.
              if (!stop.aborted) spawnError = error.message
            })
            child.on('close', resolve)
          })
        }
        return {
          exitCode,
          timedOut: stop.aborted,
          ...(spawnError ? { spawnError } : {}),
          stdout: await readTail(stdout, 200_000),
          stderr: await readTail(stderr, 20_000),
        }
      } finally {
        await stderr.close()
      }
    } finally {
      await stdout.close()
    }
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

/** The whole environment a reader command runs with. */
export function runnerEnvironment(
  host: HostEnvironment,
  env: Record<string, string>
): NodeJS.ProcessEnv {
  const path = [
    ...host.pathDirs,
    ...(process.env.PATH?.split(host.pathSeparator) ?? []),
  ]
    .filter(Boolean)
    .join(host.pathSeparator)
  const baseEnv = { ...process.env }
  delete baseEnv.CLAUDECODE
  delete baseEnv.CLAUDE_CODE_ENTRYPOINT
  delete baseEnv.CLAUDE_CODE_SSE_PORT
  return { ...baseEnv, PATH: path, ...env }
}

/** Runs a harness command to completion; the real one spawns it with the profile's environment. */
export function spawnRunner(host: HostEnvironment): RunCommand {
  return (command, options) => {
    const { env, timeoutMs, stdin, signal } = options
    const childEnv = runnerEnvironment(host, env)
    if (!stdin) return runStatusCommand(host, command, options, childEnv)
    return new Promise((resolve) => {
      let stdout = ''
      let stderr = ''
      let settled = false
      let timedOut = false
      const requests = stdin
        .trim()
        .split('\n')
        .filter((line) => line.length > 0)
      const pending = new Set<number>()
      for (const line of requests) {
        try {
          const message = JSON.parse(line) as { id?: unknown }
          if (typeof message.id === 'number') pending.add(message.id)
        } catch {
          // A notification has no id and is still written.
        }
      }
      let protocolBuffer = ''
      let rpcAnswered = false
      let sentRest = requests.length <= 1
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
      const signalChild = (sig: NodeJS.Signals) => {
        const pid = child.pid
        if (pid && process.platform !== 'win32') {
          try {
            process.kill(-pid, sig)
            return
          } catch {
            // The child is not a process-group leader.
          }
        }
        try {
          child.kill(sig)
        } catch {
          // already gone
        }
      }
      const kill = () => {
        if (!rpcAnswered) timedOut = true
        signalChild('SIGKILL')
      }
      const finish = () => {
        if (rpcAnswered) return
        rpcAnswered = true
        clearTimeout(timer)
        child.stdin?.end()
        signalChild('SIGTERM')
        killTimer = setTimeout(kill, 1000)
        killTimer.unref?.()
      }
      const timer = setTimeout(kill, timeoutMs)
      timer.unref?.()
      if (signal?.aborted) {
        timedOut = true
        done(null)
        return
      }
      try {
        child = spawn(command[0]!, command.slice(1), {
          env: childEnv,
          // A new process group so the tool and anything it starts are stopped together.
          detached: process.platform !== 'win32',
          stdio: ['pipe', 'pipe', 'pipe'],
        })
        child.stdin?.on('error', () => {})
        child.stdin?.write(requests[0] + '\n')
      } catch {
        done(null)
        return
      }
      child.stdout?.on('data', (chunk) => {
        stdout = (stdout + String(chunk)).slice(-200_000)
        protocolBuffer += String(chunk)
        const lines = protocolBuffer.split('\n')
        protocolBuffer = lines.pop() ?? ''
        for (const line of lines) {
          try {
            const event = JSON.parse(line) as { id?: unknown; result?: unknown }
            if (event.id === 1 && !sentRest) {
              if (event.result && requests.length > 1)
                child.stdin?.write(requests.slice(1).join('\n') + '\n')
              sentRest = true
              if (!event.result) pending.clear()
            }
            if (typeof event.id === 'number') pending.delete(event.id)
            if (sentRest && pending.size === 0) finish()
          } catch {
            // An app-server log line is not a protocol response.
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
}

/** The configured installation that owns a usage read. */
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
  usageSource?: 'vercel-ai-gateway' | null
  /** T3 runtime instance identifier when backed by T3. */
  t3InstanceId?: string | null
  confidence?: LimitConfidence
}

export const binaryOf = (harness: string): string =>
  (HARNESS_LAUNCH_PROFILES as Record<string, { binaries: string[] }>)[harness]
    ?.binaries[0] ?? harness

export type UsageRead =
  | {
      status: 'read'
      rows: LedgerRow[]
      complete?: false
      detectedPlan?: DetectedPlan
      /** Set when the read learned who is signed in and the rows belong to that account. */
      accountRef?: string
      /** Set when the provider answered normally without reporting any limits. */
      message?: string
    }
  | { status: 'auth-required' | 'unsupported' }
  /** The provider limited the read itself; `retryAt` is the time it gave. */
  | { status: 'rate-limited'; retryAt: number | null; message?: string }
  | { status: 'failed'; rows?: LedgerRow[]; message?: string }

export const USAGE_ERROR_MESSAGE_MAX = 200

/**
 * `claude -p /usage` scans the account's transcripts and takes 5-11 s on a busy
 * machine, past 15 s under heavy load.
 */
const READER_TIMEOUT_MS: Record<string, number> = {
  agy: 15_000,
  claude: 45_000,
  codex: 20_000,
  grok: 20_000,
  openrouter: 10_000,
}
export const readerTimeoutMs = (harness: string): number =>
  READER_TIMEOUT_MS[harness] ?? 15_000

/** Why a reader command gave no usage: timed out, its exit code, unreadable output or a spawn error. */
export function readerFailureCause(result: RunResult): string {
  if (result.spawnError) return 'spawn error'
  if (result.timedOut) return 'timed out'
  if (result.exitCode === null) return 'spawn error'
  return result.exitCode === 0
    ? 'no rows parsed'
    : `exit code ${result.exitCode}`
}

/** What a failed reader said, as one line without URLs or secrets; null when it said nothing. */
export function usageErrorMessage(...texts: string[]): string | null {
  const lines = texts
    .join('\n')
    .replace(/\u001b\[[0-9;]*[a-zA-Z]/g, '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .map((line) => {
      if (!line.startsWith('{') && !line.startsWith('[')) return line
      try {
        const reply = JSON.parse(line)
        const reason = reply?.error?.message ?? reply?.message ?? reply?.error
        return typeof reason === 'string' ? reason : ''
      } catch {
        return ''
      }
    })
    .filter(Boolean)
  return sanitizeActivityText(
    lines
      .slice(0, 3)
      .join(' ')
      .replace(/https?:\/\/\S+/gi, '[url]'),
    USAGE_ERROR_MESSAGE_MAX
  )
}

const READ_LIMITED_RE =
  /too many requests|rate[ _-]?limit(?:ed|[ _-]exceeded|[ _-]error)|\b(?:HTTP|status)(?: status)?(?: code)?:?\s*429\b/i
/** A spent quota is a reading, not a limit on reading it. */
const QUOTA_SPENT_RE = /quota|usage[ _-]limit|hit your|RESOURCE_EXHAUSTED/i

/** When a `Retry-After` value or a rate-limit message says to read again. */
function readRetryAt(text: string, now: number): number | null {
  const seconds =
    /^\s*(\d+)\s*$/.exec(text) ??
    /retry-after["']?\s*[:=]\s*["']?(\d+)\b/i.exec(text)
  if (seconds) return now + Number(seconds[1])
  const date = Date.parse(text)
  if (Number.isFinite(date)) return Math.floor(date / 1000)
  return parseQuotaReset(text, now)
}

const read = (rows: LedgerRow[], detectedPlan?: DetectedPlan): UsageRead => ({
  status: 'read',
  rows,
  ...(detectedPlan ? { detectedPlan } : {}),
})
const failed = (message?: string | null): UsageRead => ({
  status: 'failed',
  ...(message ? { message } : {}),
})
const timedOutMessage = (timeoutMs: number) =>
  `The reader did not finish within ${Math.round(timeoutMs / 1000)}s`

/** Reads the provider's quota view using a status command or RPC. */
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
): Promise<UsageRead> {
  const label = subject.account ?? subject.accountRef
  const confidence = subject.confidence ?? 'high'
  const ctx = {
    accountRef: subject.accountRef,
    buckets: deps.buckets,
    observedAt: deps.now,
    confidence,
  }
  const timeoutMs = deps.timeoutMs ?? 30_000
  const failure = (result: RunResult): UsageRead => {
    if (result.spawnError) return failed(usageErrorMessage(result.spawnError))
    const parsed = parseHarnessEnd({
      exitCode: result.exitCode,
      signal: null,
      tail: `${result.stdout}\n${result.stderr}`,
      launch: {
        harness: subject.harness,
        account: label,
        model: subject.model,
      },
      now: deps.now,
      buckets: deps.buckets,
    })
    if (parsed.class === 'auth') return { status: 'auth-required' }
    const output = `${result.stdout}\n${result.stderr}`
    const message =
      usageErrorMessage(result.stderr, result.stdout) ??
      (result.exitCode === 0
        ? 'No usage limits were found. Check the account in the provider CLI and retry.'
        : result.exitCode === null
          ? undefined
          : `The reader exited with code ${result.exitCode}`)
    if (READ_LIMITED_RE.test(output) && !QUOTA_SPENT_RE.test(output))
      return {
        status: 'rate-limited',
        retryAt: readRetryAt(output, deps.now),
        ...(message ? { message } : {}),
      }
    if (parsed.class !== 'quota')
      return failed(message ?? 'The reader returned no usage')
    return {
      status: 'failed',
      ...(message ? { message } : {}),
      rows: [
        normalizeLedgerRow({
          harnessKey: subject.harness,
          accountRef: subject.accountRef,
          bucket: parsed.bucket!,
          windowKind: parsed.windowInferred
            ? 'unknown'
            : (parsed.windowKind ?? 'unknown'),
          windowMinutes: null,
          scopeModel: null,
          state: 'exhausted',
          provenance: 'error',
          confidence,
          usedPercent: null,
          resetsAt: parsed.resetsAt ?? null,
          observedAt: deps.now,
        }),
      ],
    }
  }
  /** A reader that hangs may be waiting at a sign-in prompt, which its output shows. */
  const timedOut = (result: RunResult): UsageRead => {
    const signedOut = failure({ ...result, exitCode: 1 })
    if (signedOut.status === 'auth-required') return signedOut
    return failed(timedOutMessage(timeoutMs))
  }
  if (
    (subject.t3InstanceId && deps.t3Source) ||
    (subject.harness === 'openrouter' && subject.apiKeyEnv) ||
    (subject.usageSource === 'vercel-ai-gateway' && subject.apiKeyEnv)
  ) {
    const fetcher = deps.fetch ?? fetch
    let authRequired = false
    let limited: { retryAt: number | null } | null = null
    const env = { ...process.env, ...subject.env }
    if (
      (subject.harness === 'openrouter' ||
        subject.usageSource === 'vercel-ai-gateway') &&
      subject.apiKeyEnv &&
      !env[subject.apiKeyEnv]
    )
      return { status: 'auth-required' }
    const fetchWithStatus: typeof fetch = async (url, init) => {
      const signal =
        deps.signal && init?.signal
          ? AbortSignal.any([deps.signal, init.signal])
          : (deps.signal ?? init?.signal)
      const response = await fetcher(url, { ...init, signal })
      if (response.status === 401) authRequired = true
      if (response.status === 429) {
        const header = response.headers.get('retry-after')
        limited = { retryAt: header ? readRetryAt(header, deps.now) : null }
      }
      return response
    }
    const gateway =
      subject.usageSource === 'vercel-ai-gateway'
        ? await readVercelGatewayUsageWithLabel({
            machineId: deps.machineId ?? 'local',
            accountRef: subject.accountRef,
            harnessKey: subject.harness,
            confidence,
            apiKeyEnv: subject.apiKeyEnv!,
            env,
            observedAt: deps.now,
            signal: deps.signal,
            fetch: fetchWithStatus,
          })
        : null
    const optional = gateway
      ? gateway.rows
      : await readOptionalAccountUsage({
          machineId: deps.machineId ?? 'local',
          accountRef: subject.accountRef,
          harnessKey: subject.harness,
          confidence,
          apiKeyEnv: subject.apiKeyEnv,
          usageSource: subject.usageSource,
          t3InstanceId: subject.t3InstanceId,
          t3Source: deps.t3Source,
          env,
          observedAt: deps.now,
          signal: deps.signal,
          fetch: fetchWithStatus,
        })
    if (deps.signal?.aborted) return failed('The read was cancelled')
    // A parsed gateway response is the whole picture, so rows it no longer
    // reports are cleared; it may even report none.
    const gatewayComplete = gateway?.ok === true
    if (!optional.length && !gatewayComplete) {
      if (authRequired) return { status: 'auth-required' }
      const rateLimit = limited as { retryAt: number | null } | null
      return rateLimit
        ? { status: 'rate-limited', ...rateLimit }
        : failed('The usage endpoint returned no readings')
    }
    const detectedPlan: DetectedPlan | undefined =
      subject.usageSource === 'vercel-ai-gateway' && gateway?.passLabel
        ? {
            label: gateway.passLabel,
            source: 'vercel-gateway',
          }
        : undefined
    return {
      status: 'read',
      // Independent endpoints and T3 observations can return partial results.
      ...(gatewayComplete ? {} : { complete: false as const }),
      rows: optional.map(({ observedOnMachineId: _machine, ...row }) => row),
      ...(detectedPlan ? { detectedPlan } : {}),
    }
  }
  if (subject.harness === 'agy') {
    const result = await deps.run(
      [binaryOf('agy'), '-p', '/usage', '--output-format', 'json'],
      { env: subject.env, timeoutMs, signal: deps.signal }
    )
    if (result.timedOut) return timedOut(result)
    if (result.exitCode !== 0) return failure(result)
    const rows = readAgyUsage(result.stdout, ctx)
    const agyLabel = readAgyTier(result.stdout)
    const detectedPlan: DetectedPlan | undefined = agyLabel
      ? { label: agyLabel, source: 'agy-quota' }
      : undefined
    if (rows.length) return read(rows, detectedPlan)
    try {
      const groups = JSON.parse(result.stdout).command?.data?.groups
      if (
        Array.isArray(groups) &&
        groups.every(
          (group) =>
            Array.isArray(group.buckets) &&
            group.buckets.every(
              (bucket: { disabled?: boolean }) => bucket.disabled === true
            )
        )
      )
        return read([], detectedPlan)
    } catch {
      // An unrecognized response cannot clear existing readings.
    }
    return failure(result)
  }
  if (subject.harness === 'claude') {
    const result = await deps.run(
      [binaryOf('claude'), '-p', '/usage', '--output-format', 'json'],
      { env: subject.env, timeoutMs, signal: deps.signal }
    )
    if (result.timedOut) return timedOut(result)
    if (result.exitCode !== 0) return failure(result)
    const rows = readClaudeUsage(result.stdout, ctx)
    if (rows.length) return read(rows)
    if (
      isClaudeUsageReport(result.stdout) ||
      isClaudeUsageReport(result.stderr)
    )
      return {
        status: 'read',
        rows: [],
        message: 'The provider reported no limits',
      }
    // A signed-out claude still exits 0 with a cost summary and no quota.
    const auth = await deps
      .run([binaryOf('claude'), 'auth', 'status'], {
        env: subject.env,
        timeoutMs,
        signal: deps.signal,
      })
      .catch(() => null)
    if (auth && !auth.timedOut && /"loggedIn"\s*:\s*false/.test(auth.stdout))
      return { status: 'auth-required' }
    const diagnosis = failure(result)
    if (diagnosis.status !== 'failed' || diagnosis.rows?.length)
      return diagnosis
    return failed(
      'Claude returned no usage limits. Run /usage in Claude Code for this account.'
    )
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
        stdin:
          [
            {
              id: 1,
              method: 'initialize',
              params: {
                clientInfo: { name: 'eight76-usage', version: '1' },
                capabilities: {},
              },
            },
            { method: 'initialized', params: {} },
            { id: 2, method: 'account/rateLimits/read', params: {} },
          ]
            .map((event) => JSON.stringify(event))
            .join('\n') + '\n',
      }
    )
    if (rpc.timedOut) return timedOut(rpc)
    for (const line of rpc.stdout.split('\n')) {
      try {
        const event = JSON.parse(line)
        if (event.id !== 2) continue
        const error = event.error?.message
        if (
          typeof error === 'string' &&
          /authentication required|not logged in|unauthori[sz]ed|sign in/i.test(
            error
          )
        )
          return { status: 'auth-required' }
        if (!event.result?.rateLimits) continue
        const limits = event.result.rateLimits
        const rawPlanType = limits.planType ?? limits.plan_type
        const window = (value: Record<string, unknown> | null) =>
          value && {
            used_percent: value.usedPercent,
            window_minutes: value.windowDurationMins,
            resets_at: value.resetsAt,
          }
        const parsed = readCodexRollout(
          JSON.stringify({
            timestamp: new Date(deps.now * 1000).toISOString(),
            type: 'event_msg',
            payload: {
              type: 'token_count',
              rate_limits: {
                ...(typeof limits.limitId === 'string' && limits.limitId
                  ? { limit_id: limits.limitId }
                  : {}),
                ...(typeof rawPlanType === 'string' && rawPlanType
                  ? { plan_type: rawPlanType }
                  : {}),
                primary: window(limits.primary),
                secondary: window(limits.secondary),
              },
            },
          }),
          {
            machineId: deps.machineId ?? 'reader',
            accountRef: subject.accountRef,
            buckets: deps.buckets,
            confidence,
          }
        )
        const codexLabel =
          parsed.planType ??
          (subject.env.CODEX_HOME
            ? await readLatestCodexRolloutPlan(subject.env.CODEX_HOME)
            : null)
        const detectedPlan: DetectedPlan | undefined = codexLabel
          ? { label: codexLabel, source: 'codex-rollout' }
          : undefined
        if (parsed.limits.length)
          return read(
            parsed.limits.map(
              ({ observedOnMachineId: _machine, ...row }) => row
            ),
            detectedPlan
          )
        if (limits.primary === null && limits.secondary === null)
          return read([], detectedPlan)
      } catch {
        // A non-protocol line cannot supply a reading.
      }
    }
    return failure(rpc)
  }
  if (subject.harness === 'grok') {
    // Grok's headless agent answers billing over stdio. Initialize is sent
    // alone; the runner writes the rest after that answer. No session or prompt.
    const dir = expandConfigLocation(
      subject.env.GROK_HOME?.trim() || join(deps.host.homeDir, '.grok'),
      deps.host.homeDir
    )
    const stamp = await grokAuthStamp(dir)
    const cached = await readGrokIdentity(deps.host.homeDir, dir)
    const needsIdentity = !cached || !stamp || cached.stamp !== stamp
    const requests = [
      {
        id: 1,
        method: 'initialize',
        params: { protocolVersion: 1, clientCapabilities: {} },
      },
      { id: 2, method: '_x.ai/billing', params: {} },
      ...(needsIdentity
        ? [{ id: 3, method: '_x.ai/auth/info', params: {} }]
        : []),
    ]
    const rpc = await deps.run(
      [binaryOf('grok'), 'agent', '--no-leader', 'stdio'],
      {
        env: subject.env,
        timeoutMs,
        signal: deps.signal,
        stdin: requests.map((event) => JSON.stringify(event)).join('\n') + '\n',
      }
    )
    if (rpc.spawnError) return failed(usageErrorMessage(rpc.spawnError))
    // Auth answers can carry an email or name. Never pass that output through.
    if (rpc.timedOut) return failed(timedOutMessage(timeoutMs))
    const events = new Map<
      number,
      { result?: unknown; error?: { message?: unknown } }
    >()
    for (const line of rpc.stdout.split('\n')) {
      try {
        const event = JSON.parse(line) as {
          id?: unknown
          result?: unknown
          error?: { message?: unknown }
        }
        if (typeof event.id === 'number') events.set(event.id, event)
      } catch {
        // A notification between answers is not a reading.
      }
    }
    const billing = events.get(2)
    if (!billing) return failed('The billing read returned no answer')
    const error =
      typeof billing.error?.message === 'string' ? billing.error.message : ''
    if (
      /not logged in|unauthori[sz]ed|sign in|authentication required|auth required/i.test(
        error
      )
    )
      return { status: 'auth-required' }
    if (/method not found|unknown method/i.test(error))
      return failed('Grok has no billing method')
    if (billing.error) return failed('The billing read failed')
    const parsed = readGrokBilling(billing.result, ctx)
    if (!parsed.ok) return failed(parsed.message)
    let accountRef = subject.accountRef
    const principal = grokPrincipalId(events.get(3)?.result)
    if (principal && stamp) {
      await rememberGrokIdentity(deps.host.homeDir, dir, principal, stamp)
      const salt = (await readMachineCredential(deps.host.homeDir))
        ?.accountRefSalt
      if (salt)
        accountRef = computeAccountRef({
          salt,
          providerKey: 'xai',
          identity: principal,
        })
    }
    const row =
      accountRef === parsed.row.accountRef
        ? parsed.row
        : { ...parsed.row, accountRef }
    return {
      status: 'read',
      rows: [row],
      ...(parsed.plan ? { detectedPlan: parsed.plan } : {}),
      ...(accountRef !== subject.accountRef ? { accountRef } : {}),
    }
  }
  return { status: 'unsupported' }
}

/** A lock one holder at a time owns; the cross-machine OperationLock client satisfies it. */
