import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { MachineInventoryReport } from '@876/projects'

import {
  DEFAULT_KEEP_ALIVE_SETTINGS,
  type KeepAliveSettings,
} from '@876/projects/accounts'

import type { HostEnvironment } from '../env.js'
import {
  missingAccountConfig,
  readInstallRoutes,
  detectAccountPlanLabel,
  resolveRouteAccount,
} from './accounts.js'
import type { BucketMap } from './buckets.js'
import { getCatalogModelsForHarness } from './preflight.js'
import { readAgyOfferedModels } from './ping-models.js'
import type { InstallRoute } from './launch-target.js'
import { parseHarnessEnd } from './quota-parsers.js'
import { binaryOf, type RunCommand } from './usage-collector.js'
import { isLiveReading, mergeRows, type LedgerRow } from './usage-ledger.js'
import { profileEnvironment } from './usage-snapshot.js'

/** A five-hour window; an idle window is only worth starting when none runs. */
const WINDOW = 5 * 3600
const STALE = 30 * 60
/** Claude rounds a window start down, so a window can end 4 hours after its ping. */
const RETRY_SPAN = 4 * 3600
const MIN_GAP = 15 * 60
const MAX_IN_SPAN = 3
const KEEP_RECORDS = 50
/** A listed time stays due this long: longer than the gap between two ticks. */
const SCHEDULE_DUE = 40 * 60
/** How often a waiting launch may ask for the same account again, in seconds. */
export const LAUNCH_CHECK_GAP = 5 * 60
/** The harnesses a ping command exists for. */
const PINGABLE_HARNESSES = new Set(['claude', 'codex', 'agy'])
export const NO_MODEL_REASON = 'no keep-alive model set'
const notOffered = (model: string) =>
  `ping model ${model} not offered, nor any model in its bucket`
const MODELS_UNLISTED =
  'offered models could not be listed; the account may be signed out'
const SIGNED_OUT = 'signed out since the last ping; sign in again'
const QUOTA_USED_UP = 'quota used up until its reset'
export const KEEPALIVE_TICK_MS = 30 * 60_000
export const PING_TIMEOUT_MS = 120_000
export const PING_PROMPT = 'ping'
export const PING_SYSTEM_PROMPT = 'Reply with exactly: pong'

export const KEEPALIVE_ALLOWED_KEY = 'usage.keepAlive.allowed'
export const KEEPALIVE_ENABLED_KEY = 'usage.keepAlive.enabled'

// ---------------------------------------------------------------------------
// Decision (pure)

export type PingOutcome =
  'ok' | 'quota-exhausted' | 'auth-required' | 'timeout' | 'failed'

export type PingRecord = {
  /** Epoch seconds. */
  at: number
  account: string
  bucket: string
  harness?: string
  model: string
  outcome: PingOutcome
  pong: boolean
  /** For `quota-exhausted`: epoch seconds the bucket reopens. */
  until?: number
  /** The five-hour window's used percentage when the ping was sent. */
  usedPercentBefore?: number | null
  /** What the first ledger reading after the ping showed. */
  change?: {
    usedPercentBefore: number | null
    usedPercentAfter: number | null
    resetsAt: number | null
    observedAt: number
  }
}

export type BucketReading = {
  usedPercent: number | null
  resetsAt: number | null
  observedAt: number
  /** The bucket is out of quota now. */
  exhausted: boolean
  /** The account's newest reading no longer lists this window. */
  dropped: boolean
}

export type KeepAliveInput = {
  /** The bucket's newest five-hour reading, or null when the ledger has none. */
  reading: BucketReading | null
  /** When the account was last read at all, in epoch seconds. */
  accountReadAt: number | null
  /** Pings already sent for this account and bucket. */
  pings: readonly PingRecord[]
  now: number
  /** The usage reader has just been asked; do not ask for a reading again. */
  afterRead?: boolean
}

export type KeepAliveDecision = {
  action: 'ping' | 'skip' | 'read-first'
  reason: string
}

/**
 * Whether to start the next five-hour window. An idle agy or Codex window is
 * reported as 0% used with a reset that slides (always read time plus five
 * hours), so a reset in the future alone does not mean a window runs.
 */
export function decideKeepAlive(input: KeepAliveInput): KeepAliveDecision {
  const { reading, pings, now } = input
  const readAt = input.accountReadAt ?? reading?.observedAt ?? 0
  const fresh = readAt > 0 && now - readAt <= STALE
  const blocked = [...pings]
    .reverse()
    .find((p) => p.outcome === 'quota-exhausted' && (p.until ?? 0) > now)
  if (blocked)
    return { action: 'skip', reason: QUOTA_USED_UP }
  if (reading?.exhausted)
    return { action: 'skip', reason: QUOTA_USED_UP }

  if (reading?.resetsAt) {
    const sliding =
      !reading.usedPercent &&
      reading.resetsAt - reading.observedAt >= WINDOW - 90
    if (
      now < reading.resetsAt &&
      reading.resetsAt <= now + WINDOW + 600 &&
      !sliding &&
      !reading.dropped
    )
      return { action: 'skip', reason: 'window running' }
  }

  const recent = pings.filter((p) => now - p.at < WINDOW)
  const last = recent.reduce<PingRecord | null>(
    (a, b) => (!a || b.at > a.at ? b : a),
    null
  )
  if (last && now - last.at < MIN_GAP)
    return { action: 'skip', reason: 'waiting for the last ping to show' }
  if (!fresh && recent.some((p) => p.outcome === 'ok'))
    return { action: 'skip', reason: 'no fresh reading, pinged within 5 hours' }
  if (recent.filter((p) => now - p.at < RETRY_SPAN).length >= MAX_IN_SPAN)
    return {
      action: 'skip',
      reason: '3 pings in 4 hours did not start a window',
    }
  if (!fresh && !input.afterRead)
    return { action: 'read-first', reason: 'reading older than 30 minutes' }
  return {
    action: 'ping',
    reason: fresh ? 'no window running' : 'no fresh reading',
  }
}

// ---------------------------------------------------------------------------
// Policy (pure)

const scheduleSlots = (
  schedule: readonly string[],
  now: number,
  days: number[]
) =>
  schedule.flatMap((time) => {
    const [hours, minutes] = time.split(':').map(Number)
    return days.map((day) => {
      const date = new Date(now * 1000)
      date.setDate(date.getDate() + day)
      date.setHours(hours!, minutes!, 0, 0)
      return Math.floor(date.getTime() / 1000)
    })
  })

/** The latest listed local time that is due now, in epoch seconds. */
export function dueScheduleSlot(
  schedule: readonly string[],
  now: number
): number | null {
  const due = scheduleSlots(schedule, now, [-1, 0]).filter(
    (slot) => slot <= now && now - slot < SCHEDULE_DUE
  )
  return due.length ? Math.max(...due) : null
}

/** The next listed local time after now, in epoch seconds. */
export function nextScheduleSlot(
  schedule: readonly string[],
  now: number
): number | null {
  const later = scheduleSlots(schedule, now, [0, 1]).filter(
    (slot) => slot > now
  )
  return later.length ? Math.min(...later) : null
}

/** The policy says when a ping is wanted; the window and retry rules still apply. */
export function decideByPolicy(
  input: KeepAliveInput & {
    settings: Pick<KeepAliveSettings, 'policy' | 'schedule'>
    /** A launch for this account is queued or held. */
    launchWaiting?: boolean
  }
): KeepAliveDecision {
  if (input.settings.policy === 'schedule') {
    const slot = dueScheduleSlot(input.settings.schedule, input.now)
    if (slot === null)
      return { action: 'skip', reason: 'no scheduled time due' }
    if (input.pings.some((p) => p.at >= slot))
      return { action: 'skip', reason: 'scheduled time already pinged' }
  }
  if (input.settings.policy === 'before-work' && !input.launchWaiting)
    return { action: 'skip', reason: 'no launch waiting' }
  return decideKeepAlive(input)
}

/** The bucket's reading and the account's last read time, from ledger rows. */
export function bucketReading(
  rows: readonly LedgerRow[],
  scope: {
    harnessKey: string
    accountRef: string
    bucket: string
    model: string
  },
  now: number
): { reading: BucketReading | null; accountReadAt: number | null } {
  const account = rows.filter(
    (row) =>
      row.harnessKey === scope.harnessKey &&
      row.accountRef === scope.accountRef &&
      isLiveReading(row)
  )
  const accountReadAt = account.reduce<number | null>(
    (t, row) => (t === null ? row.observedAt : Math.max(t, row.observedAt)),
    null
  )
  const model = scope.model.toLowerCase()
  const mine = mergeRows(account).filter(
    (row) =>
      !row.cleared &&
      row.bucket === scope.bucket &&
      (!row.scopeModel || model.includes(row.scopeModel.toLowerCase()))
  )
  const fresh = accountReadAt !== null && now - accountReadAt <= STALE
  const exhausted = mine.some(
    (row) =>
      row.state === 'exhausted' &&
      (row.resetsAt ? row.resetsAt > now : now - row.observedAt <= STALE)
  )
  const five = mine
    .filter((row) => row.windowKind === 'five_hour')
    .reduce<LedgerRow | null>(
      (a, b) => (!a || b.observedAt > a.observedAt ? b : a),
      null
    )
  if (!five) {
    return {
      reading: exhausted
        ? {
            usedPercent: null,
            resetsAt: null,
            observedAt: accountReadAt ?? 0,
            exhausted,
            dropped: false,
          }
        : null,
      accountReadAt,
    }
  }
  return {
    reading: {
      usedPercent: five.usedPercent,
      resetsAt: five.resetsAt,
      observedAt: five.observedAt,
      exhausted,
      dropped: fresh && accountReadAt - five.observedAt > 60,
    },
    accountReadAt,
  }
}

// ---------------------------------------------------------------------------
// Command (pure)

export type PingAccount = {
  /** The harness program. */
  binary: string
  /** The account's own environment: config folder or home. */
  env: Record<string, string>
  /** An empty folder under the daemon state folder. */
  workDir: string
}
export type PingModel = { model: string; effort?: string }
export type PingCommand = {
  command: string[]
  env: Record<string, string>
  cwd: string
  timeoutMs: number
}

export const CODEX_INSTRUCTIONS_FILE = 'codex-instructions.md'

const CODEX_DISABLED_FEATURES = [
  'apps',
  'plugins',
  'hooks',
  'shell_tool',
  'unified_exec',
  'view_image',
  'image_generation',
  'multi_agent',
  'goals',
  'skill_search',
  'tool_suggest',
  'browser_use',
  'computer_use',
  'sleep_tool',
  'shell_snapshot',
]
const CODEX_OFF_SETTINGS = [
  'include_permissions_instructions',
  'include_environment_context',
  'include_apps_instructions',
  'include_collaboration_mode_instructions',
  'skills.include_instructions',
  'analytics.enabled',
]

/**
 * One tiny prompt with no tools, MCP, hooks or saved session, run in an empty
 * folder. The flags are the ones the cron scripts proved on the live accounts.
 */
export function buildPingCommand(
  harness: string,
  account: PingAccount,
  ping: PingModel,
  options: { withoutAgent?: boolean } = {}
): PingCommand {
  const effort = ping.effort
  const base = { cwd: account.workDir, timeoutMs: PING_TIMEOUT_MS }
  if (harness === 'claude') {
    return {
      ...base,
      command: [
        account.binary,
        '--safe-mode',
        '--strict-mcp-config',
        '--tools',
        '',
        '--system-prompt',
        PING_SYSTEM_PROMPT,
        '-p',
        PING_PROMPT,
        '--model',
        ping.model,
        ...(effort ? ['--effort', effort] : []),
        '--output-format',
        'json',
      ],
      env: {
        ...account.env,
        DISABLE_PROMPT_CACHING: '1',
        DISABLE_AUTOUPDATER: '1',
        CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
      },
    }
  }
  if (harness === 'codex') {
    const options_: string[] = [
      'exec',
      '--ephemeral',
      '--json',
      '--skip-git-repo-check',
      '--ignore-user-config',
      '--ignore-rules',
      '-m',
      ping.model,
      '-s',
      'read-only',
      ...(effort
        ? ['-c', `model_reasoning_effort=${JSON.stringify(effort)}`]
        : []),
      '-c',
      'web_search="disabled"',
      '-c',
      `model_instructions_file="${join(account.workDir, CODEX_INSTRUCTIONS_FILE)}"`,
      '-c',
      'project_doc_max_bytes=0',
      ...CODEX_OFF_SETTINGS.flatMap((key) => ['-c', `${key}=false`]),
      ...CODEX_DISABLED_FEATURES.flatMap((feature) => ['--disable', feature]),
    ]
    return {
      ...base,
      command: [account.binary, ...options_, PING_PROMPT],
      env: { ...account.env },
    }
  }
  if (harness === 'agy') {
    return {
      ...base,
      command: [
        account.binary,
        '-p',
        PING_PROMPT,
        '--model',
        ping.model,
        ...(options.withoutAgent ? [] : ['--agent', 'ping']),
        '--print-timeout',
        '100s',
        '--output-format',
        'json',
      ],
      env: { ...account.env },
    }
  }
  throw new Error(`No keep-alive ping for harness ${harness}`)
}

/** Creates the empty working folder and the files the ping commands read. */
export async function prepareKeepAliveWorkDir(workDir: string): Promise<void> {
  const agent = join(workDir, '.agents', 'agents', 'ping')
  await mkdir(agent, { recursive: true, mode: 0o755 })
  await writeFile(
    join(workDir, CODEX_INSTRUCTIONS_FILE),
    `${PING_SYSTEM_PROMPT}\n`
  )
  await writeFile(
    join(agent, 'agent.md'),
    `---\nname: ping\ndescription: Replies pong\nmainAgent: true\nsubagent: false\ninheritMcp: false\ntools: []\n---\n\n# System Prompt\n\n${PING_SYSTEM_PROMPT}\n`
  )
}

// ---------------------------------------------------------------------------
// Stored pings

export type KeepAliveFile = { pings: Record<string, PingRecord[]> }
export const keepAlivePath = (stateDir: string) =>
  join(stateDir, 'keepalive.json')
export const pingKey = (account: string, bucket: string) =>
  `${account}|${bucket}`

export async function readKeepAliveFile(
  stateDir: string
): Promise<KeepAliveFile> {
  try {
    const raw: unknown = JSON.parse(
      await readFile(keepAlivePath(stateDir), 'utf8')
    )
    const pings = (raw as KeepAliveFile | null)?.pings
    if (pings && typeof pings === 'object' && !Array.isArray(pings))
      return {
        pings: Object.fromEntries(
          Object.entries(pings).filter(([, list]) => Array.isArray(list))
        ),
      }
  } catch {
    // Missing or damaged: start empty.
  }
  return { pings: {} }
}

async function writeKeepAliveFile(
  stateDir: string,
  file: KeepAliveFile
): Promise<void> {
  await mkdir(stateDir, { recursive: true, mode: 0o700 })
  const pending = `${keepAlivePath(stateDir)}.${process.pid}.tmp`
  await writeFile(pending, JSON.stringify(file, null, 2), { mode: 0o600 })
  await rename(pending, keepAlivePath(stateDir))
}

export async function appendPing(
  stateDir: string,
  record: PingRecord
): Promise<void> {
  const file = await readKeepAliveFile(stateDir)
  const key = pingKey(record.account, record.bucket)
  file.pings[key] = [...(file.pings[key] ?? []), record].slice(-KEEP_RECORDS)
  await writeKeepAliveFile(stateDir, file)
}

/** Notes on each recent ping what the first reading taken after it showed. */
async function recordPingChanges(
  stateDir: string,
  accounts: readonly KeepAliveAccount[],
  rows: readonly LedgerRow[],
  now: number
): Promise<void> {
  const file = await readKeepAliveFile(stateDir)
  let changed = false
  for (const record of Object.values(file.pings).flat()) {
    if (record.change || now - record.at > WINDOW) continue
    const account = accounts.find(
      ({ accountRef, harness }) =>
        accountRef === record.account &&
        (!record.harness || harness === record.harness)
    )
    if (!account) continue
    const { reading } = bucketReading(
      rows,
      {
        harnessKey: account.harness,
        accountRef: record.account,
        bucket: record.bucket,
        model: record.model,
      },
      now
    )
    if (!reading || reading.observedAt <= record.at) continue
    record.change = {
      usedPercentBefore: record.usedPercentBefore ?? null,
      usedPercentAfter: reading.usedPercent,
      resetsAt: reading.resetsAt,
      observedAt: reading.observedAt,
    }
    changed = true
  }
  if (changed) await writeKeepAliveFile(stateDir, file)
}

// ---------------------------------------------------------------------------
// Accounts

export type KeepAliveAccount = {
  /** Install id used to read this account's usage. */
  name: string
  harness: string
  accountRef: string
  /** Masked name when known, else harness and plan. */
  display: string
  status: 'active' | 'exhausted' | 'suspended' | 'disabled'
  env: Record<string, string>
  route: InstallRoute
}

/** One entry per subscription this machine can reach, from installs. */
export async function listKeepAliveAccounts(
  host: HostEnvironment
): Promise<KeepAliveAccount[]> {
  const found = new Map<string, KeepAliveAccount>()
  const routes = await readInstallRoutes(host.homeDir)
  for (const [name, route] of Object.entries(routes)) {
    if (!PINGABLE_HARNESSES.has(route.harness) || route.runtime === 't3')
      continue
    if (await missingAccountConfig(host, route)) continue
    const env = profileEnvironment(route, host.homeDir)
    const resolved = await resolveRouteAccount(
      host,
      { ...route, env },
      { readOnly: true }
    )
    const key = `${route.harness}|${resolved.accountRef}`
    if (found.has(key)) continue
    const plan =
      (await detectAccountPlanLabel({
        homeDir: host.homeDir,
        accountRef: resolved.accountRef,
        accountKey: resolved.account?.accountKey ?? name,
        instance: resolved.instance,
      })) ?? resolved.account?.planLabel
    found.set(key, {
      name,
      harness: route.harness,
      accountRef: resolved.accountRef,
      display: [resolved.label, plan].filter(Boolean).join(' '),
      status: resolved.account?.status ?? 'active',
      env,
      route,
    })
  }
  return [...found.values()]
}

// ---------------------------------------------------------------------------
// Tick

export type KeepAliveDeps = {
  /** Epoch seconds. */
  now: () => number
  stateDir: string
  buckets: BucketMap
  /** The owner's two preferences; both must be true. */
  preferences: () => Promise<{ allowed: boolean; enabled: boolean }>
  accounts: () => Promise<KeepAliveAccount[]>
  /** Each account's keep-alive setting by accountRef; null when the server cannot be asked. */
  settings: () => Promise<Map<string, KeepAliveSettings> | null>
  /** Which accounts this machine may ping now; null when the server cannot be asked. */
  lease: (accountRefs: string[]) => Promise<Set<string> | null>
  readLedger: () => Promise<LedgerRow[]>
  /** Asks the usage reader to read one account now. */
  readAccount: (account: KeepAliveAccount) => Promise<void>
  /** Models the account's harness offers; null when they cannot be listed. */
  offeredModels: (account: KeepAliveAccount) => Promise<string[] | null>
  run: RunCommand
  log?: (message: string) => void
}

export type KeepAliveTickResult = {
  enabled: boolean
  /** The next listed time of any scheduled account, in epoch seconds. */
  nextScheduledAt?: number
  entries: Array<{
    account: string
    bucket: string
    decision: KeepAliveDecision
    outcome?: PingOutcome
  }>
}

function outcomeOf(
  result: Awaited<ReturnType<RunCommand>>,
  account: KeepAliveAccount,
  model: string,
  now: number,
  buckets: BucketMap
): { outcome: PingOutcome; pong: boolean; until?: number } {
  const text = `${result.stdout}\n${result.stderr}`
  const pong = /pong/i.test(result.stdout)
  if (result.timedOut) return { outcome: 'timeout', pong: false }
  const parsed = parseHarnessEnd({
    exitCode: result.exitCode,
    signal: null,
    tail: text,
    launch: { harness: account.harness, account: account.display, model },
    now,
    buckets,
  })
  if (parsed.class === 'quota')
    return {
      outcome: 'quota-exhausted',
      pong: false,
      until: parsed.resetsAt ?? now + 3600,
    }
  if (parsed.class === 'auth') return { outcome: 'auth-required', pong: false }
  if (result.exitCode === 0) return { outcome: 'ok', pong }
  return { outcome: 'failed', pong: false }
}

/** Why an account is never pinged under its setting, or the model it is pinged with. */
function pingFor(
  settings: Map<string, KeepAliveSettings> | null,
  accountRef: string
):
  | { settings: KeepAliveSettings; model: string; skip?: never }
  | { settings: KeepAliveSettings; skip: string } {
  const setting = settings?.get(accountRef) ?? DEFAULT_KEEP_ALIVE_SETTINGS
  if (!settings)
    return { settings: setting, skip: 'keep-alive settings unavailable' }
  if (!setting.model) return { settings: setting, skip: NO_MODEL_REASON }
  if (!setting.enabled)
    return { settings: setting, skip: 'keep-alive off for this account' }
  return { settings: setting, model: setting.model }
}

const scopeOf = (
  account: KeepAliveAccount,
  buckets: BucketMap,
  model: string | null
) => ({
  harnessKey: account.harness,
  accountRef: account.accountRef,
  bucket: buckets.bucketOf(account.harness, model),
  model: model ?? '',
})


const EFFORT_RANK = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max']
/** Cost order within one model: its effort suffix, lowest first; no suffix sorts as medium. */
const effortRank = (model: string) => {
  const suffix = /-([a-z]+)$/.exec(model)?.[1] ?? 'medium'
  const rank = EFFORT_RANK.indexOf(suffix)
  return rank < 0 ? EFFORT_RANK.indexOf('medium') : rank
}

/**
 * The model to ping: the configured one when the account offers it, else the
 * lowest-effort offered model in the same usage bucket, so the same window is
 * kept alive. Null when the account offers nothing in that bucket.
 */
export function pickPingModel(
  wanted: string,
  offered: readonly string[],
  harness: string,
  buckets: BucketMap
): string | null {
  if (offered.includes(wanted)) return wanted
  const bucket = buckets.bucketOf(harness, wanted)
  const sameBucket = offered
    .map((model, index) => ({ model, index }))
    .filter(({ model }) => buckets.bucketOf(harness, model) === bucket)
  sameBucket.sort(
    (a, b) => effortRank(a.model) - effortRank(b.model) || a.index - b.index
  )
  return sameBucket[0]?.model ?? null
}

/** Skip reasons that are logged, once per change, because they last. */
const LASTING_SKIPS = (reason: string) =>
  reason === MODELS_UNLISTED ||
  reason === SIGNED_OUT ||
  reason === QUOTA_USED_UP ||
  reason.startsWith('ping model ') ||
  reason.startsWith('account ')

/**
 * The newest ping for this bucket found the account signed out, and the usage
 * reader has not read it since: pinging again would fail the same way.
 */
async function signedOutSinceLastPing(
  deps: Pick<KeepAliveDeps, 'stateDir' | 'now'>,
  key: string,
  scope: ReturnType<typeof scopeOf>,
  readLedger: () => Promise<LedgerRow[]>
): Promise<boolean> {
  const history = (await readKeepAliveFile(deps.stateDir)).pings[key] ?? []
  const last = history.reduce<PingRecord | null>(
    (a, b) => (!a || b.at > a.at ? b : a),
    null
  )
  if (last?.outcome !== 'auth-required') return false
  const { accountReadAt } = bucketReading(await readLedger(), scope, deps.now())
  return accountReadAt === null || accountReadAt <= last.at
}

/**
 * One pass: decide for each active account under its setting, ping where
 * needed. With `waitingAccountRef`, only that account is looked at, as one a
 * queued or held launch waits for, and only under the before-work policy.
 */
export async function runKeepAliveTick(
  deps: KeepAliveDeps,
  options: {
    waitingAccountRef?: string
    /** The last logged skip per account, kept across ticks so a lasting skip is logged once. */
    notices?: Map<string, string>
  } = {}
): Promise<KeepAliveTickResult> {
  const notices = options.notices ?? new Map<string, string>()
  /** Logs a lasting skip once per change of reason; any other outcome clears it. */
  const noteSkip = (
    account: KeepAliveAccount,
    bucket: string | null,
    reason: string | null
  ) => {
    // A null bucket is the account as a whole (its status).
    const key = `${account.accountRef}|${bucket ?? '*'}`
    if (reason === null || !LASTING_SKIPS(reason)) {
      notices.delete(key)
      return
    }
    if (notices.get(key) === reason) return
    notices.set(key, reason)
    deps.log?.(
      `Keep-alive: ${account.display}${bucket ? ` ${bucket}` : ''}: ${reason}, skipped`
    )
  }
  const prefs = await deps
    .preferences()
    .catch(() => ({ allowed: false, enabled: false }))
  const result: KeepAliveTickResult = {
    enabled: prefs.allowed && prefs.enabled,
    entries: [],
  }
  if (!result.enabled) return result
  const accounts = await deps.accounts()
  if (!accounts.length) return result
  const readLedger = () => deps.readLedger().catch(() => [])
  if (options.waitingAccountRef === undefined)
    await recordPingChanges(
      deps.stateDir,
      accounts,
      await readLedger(),
      deps.now()
    )
  const settings = await deps.settings().catch(() => null)
  const waiting = options.waitingAccountRef
  const chosen = accounts.filter((account) => {
    if (waiting !== undefined)
      return (
        account.status === 'active' &&
        account.accountRef === waiting &&
        settings?.get(waiting)?.policy === 'before-work'
      )
    if (account.status === 'active') return true
    noteSkip(account, null, `account ${account.status}`)
    return false
  })
  if (!chosen.length) return result
  const workDir = join(deps.stateDir, 'keepalive-work')
  for (const account of chosen) {
    const wanted = pingFor(settings, account.accountRef)
    if (wanted.skip !== undefined) {
      result.entries.push({
        account: account.accountRef,
        bucket: deps.buckets.bucketOf(account.harness, wanted.settings.model),
        decision: { action: 'skip', reason: wanted.skip },
      })
      continue
    }
    noteSkip(account, null, null)
    const bucket = deps.buckets.bucketOf(account.harness, wanted.model)
    if (wanted.settings.policy === 'schedule') {
      const next = nextScheduleSlot(wanted.settings.schedule, deps.now())
      if (next !== null)
        result.nextScheduledAt = Math.min(next, result.nextScheduledAt ?? next)
    }
    const skip = (reason: string) => {
      noteSkip(account, bucket, reason)
      result.entries.push({
        account: account.accountRef,
        bucket,
        decision: { action: 'skip', reason },
      })
    }
    const offered = await deps.offeredModels(account).catch(() => null)
    if (!offered) {
      skip(MODELS_UNLISTED)
      continue
    }
    const model = pickPingModel(
      wanted.model,
      offered,
      account.harness,
      deps.buckets
    )
    if (!model) {
      skip(notOffered(wanted.model))
      continue
    }
    const scope = scopeOf(account, deps.buckets, model)
    const key = pingKey(account.accountRef, bucket)
    if (await signedOutSinceLastPing(deps, key, scope, readLedger)) {
      skip(SIGNED_OUT)
      continue
    }
    let before: number | null = null
    const decide = async (afterRead: boolean) => {
      const history = (await readKeepAliveFile(deps.stateDir)).pings[key] ?? []
      const now = deps.now()
      const { reading, accountReadAt } = bucketReading(
        await readLedger(),
        scope,
        now
      )
      before = reading?.usedPercent ?? null
      return decideByPolicy({
        reading,
        accountReadAt,
        pings: history,
        now,
        afterRead,
        settings: wanted.settings,
        launchWaiting: waiting === account.accountRef,
      })
    }
    let decision = await decide(false)
    if (decision.action !== 'skip') {
      // Acquire just before use so earlier accounts cannot run out the lease.
      const leased = await deps.lease([account.accountRef]).catch(() => null)
      if (!leased?.has(account.accountRef))
        decision = {
          action: 'skip',
          reason: leased
            ? 'account leased by another machine'
            : 'account lease unavailable',
        }
    }
    if (decision.action === 'read-first') {
      await deps.readAccount(account).catch(() => undefined)
      decision = await decide(true)
    }
    const entry: KeepAliveTickResult['entries'][number] = {
      account: account.accountRef,
      bucket,
      decision,
    }
    result.entries.push(entry)
    noteSkip(account, bucket, decision.action === 'skip' ? decision.reason : null)
    if (decision.action !== 'ping') continue
    await prepareKeepAliveWorkDir(workDir)
    const ping = {
      model,
      ...(wanted.settings.effort ? { effort: wanted.settings.effort } : {}),
    }
    const attempt = (withoutAgent: boolean) => {
      const built = buildPingCommand(
        account.harness,
        { binary: binaryOf(account.harness), env: account.env, workDir },
        ping,
        { withoutAgent }
      )
      return deps.run(built.command, {
        env: built.env,
        timeoutMs: built.timeoutMs,
        cwd: built.cwd,
      })
    }
    let run = await attempt(false)
    // Only a rejected agent name spent no tokens: retry with the default agent.
    if (
      account.harness === 'agy' &&
      run.exitCode !== 0 &&
      /unknown agent/i.test(`${run.stdout}${run.stderr}`)
    )
      run = await attempt(true)
    const at = deps.now()
    const outcome = outcomeOf(run, account, model, at, deps.buckets)
    await appendPing(deps.stateDir, {
      at,
      account: account.accountRef,
      bucket,
      harness: account.harness,
      model,
      usedPercentBefore: before,
      ...outcome,
    })
    entry.outcome = outcome.outcome
    deps.log?.(
      `Keep-alive: ${account.display} ${bucket} ${model}: ${outcome.outcome}`
    )
    // Let the next reading show the new window.
    await deps.readAccount(account).catch(() => undefined)
    await recordPingChanges(
      deps.stateDir,
      [account],
      await readLedger(),
      deps.now()
    )
  }
  return result
}

/**
 * Runs the periodic tick and the checks a waiting launch asks for one after
 * another, so two of them never ping the same account at once. A scheduled
 * time that falls between two ticks gets its own tick.
 */
export function createKeepAliveRunner(
  deps: () => Promise<KeepAliveDeps>,
  options: {
    log?: (message: string) => void
    /** Epoch seconds. */
    now?: () => number
  } = {}
) {
  const now = options.now ?? (() => Math.floor(Date.now() / 1000))
  const checked = new Map<string, number>()
  const notices = new Map<string, string>()
  let tail: Promise<unknown> = Promise.resolve()
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false
  const serial = (waitingAccountRef?: string): Promise<void> => {
    const work = tail.then(async () => {
      if (stopped) return
      const result = await runKeepAliveTick(await deps(), {
        waitingAccountRef,
        notices,
      })
      if (waitingAccountRef !== undefined || stopped) return
      clearTimeout(timer)
      if (result.nextScheduledAt === undefined) return
      timer = setTimeout(
        () => void serial(),
        Math.max(0, result.nextScheduledAt - now()) * 1000 + 1000
      )
      timer.unref()
    })
    tail = work.catch((error) =>
      options.log?.(`Keep-alive failed: ${String(error)}`)
    )
    return tail as Promise<void>
  }
  return {
    tick: () => serial(),
    /** The launch queue calls this while a launch for the account is queued or held. */
    launchWaiting(accountRef: string): Promise<void> {
      const at = now()
      if (at - (checked.get(accountRef) ?? -Infinity) < LAUNCH_CHECK_GAP)
        return Promise.resolve()
      checked.set(accountRef, at)
      return serial(accountRef)
    },
    stop() {
      stopped = true
      clearTimeout(timer)
    },
  }
}

/** The decisions now, without pinging or reading: for `eight76 keepalive status`. */
export type KeepAliveStatusRow = {
  account: string
  accountRef: string
  harness: string
  bucket: string
  accountStatus: KeepAliveAccount['status']
  policy: KeepAliveSettings['policy']
  model: string | null
  decision: KeepAliveDecision
  lastPing: Pick<
    PingRecord,
    'at' | 'outcome' | 'pong' | 'model' | 'change'
  > | null
}

export async function keepAliveStatus(
  deps: Pick<
    KeepAliveDeps,
    | 'now'
    | 'stateDir'
    | 'buckets'
    | 'accounts'
    | 'settings'
    | 'readLedger'
    | 'offeredModels'
  >
): Promise<KeepAliveStatusRow[]> {
  const rows: KeepAliveStatusRow[] = []
  const stored = await readKeepAliveFile(deps.stateDir)
  const ledger = await deps.readLedger().catch(() => [])
  const settings = await deps.settings().catch(() => null)
  for (const account of await deps.accounts()) {
    const wanted = pingFor(settings, account.accountRef)
    const scope = scopeOf(account, deps.buckets, wanted.settings.model)
    const history =
      stored.pings[pingKey(account.accountRef, scope.bucket)] ?? []
    const last = history.reduce<PingRecord | null>(
      (a, b) => (!a || b.at > a.at ? b : a),
      null
    )
    let decision: KeepAliveDecision
    let offered: string[] | null = null
    if (account.status !== 'active')
      decision = { action: 'skip', reason: `account ${account.status}` }
    else if (wanted.skip !== undefined)
      decision = { action: 'skip', reason: wanted.skip }
    else if (!(offered = await deps.offeredModels(account).catch(() => null)))
      decision = { action: 'skip', reason: MODELS_UNLISTED }
    else if (
      !pickPingModel(wanted.model, offered, account.harness, deps.buckets)
    )
      decision = { action: 'skip', reason: notOffered(wanted.model) }
    else {
      const now = deps.now()
      const { reading, accountReadAt } = bucketReading(ledger, scope, now)
      decision = decideByPolicy({
        reading,
        accountReadAt,
        pings: history,
        now,
        settings: wanted.settings,
      })
    }
    rows.push({
      account: account.display,
      accountRef: account.accountRef,
      harness: account.harness,
      bucket: scope.bucket,
      accountStatus: account.status,
      policy: wanted.settings.policy,
      model: wanted.settings.model,
      decision,
      lastPing: last
        ? {
            at: last.at,
            outcome: last.outcome,
            pong: last.pong,
            model: last.model,
            change: last.change,
          }
        : null,
    })
  }
  return rows
}

/** The offered models: agy lists them per account (cached a day); others use the catalog. */
export function defaultOfferedModels(stateDir: string, now: () => number) {
  return async (account: KeepAliveAccount): Promise<string[] | null> => {
    if (account.harness === 'agy')
      return readAgyOfferedModels({
        stateDir,
        accountRef: account.accountRef,
        env: { ...process.env, ...account.env },
        now: now() * 1000,
      })
    return getCatalogModelsForHarness(account.harness as never)
  }
}

export async function collectAccountModels(
  host: HostEnvironment,
  stateDir: string
): Promise<NonNullable<MachineInventoryReport['accountModels']>> {
  const accounts = (await listKeepAliveAccounts(host)).slice(0, 100)
  const offeredModels = defaultOfferedModels(stateDir, () =>
    Math.floor(Date.now() / 1000)
  )
  const reports: NonNullable<MachineInventoryReport['accountModels']> = []
  for (let index = 0; index < accounts.length; index += 4) {
    const batch = await Promise.all(
      accounts.slice(index, index + 4).map(async (account) => {
        const offered = await offeredModels(account).catch(() => null)
        const models = offered
          ?.filter((model) => model.length > 0 && model.length <= 200)
          .slice(0, 500)
        return models?.length
          ? [
              {
                accountRef: account.accountRef,
                harnessKey: account.harness,
                models,
              },
            ]
          : []
      })
    )
    reports.push(...batch.flat())
  }
  return reports
}
