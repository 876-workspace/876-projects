import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import type { HostEnvironment } from '../env.js'
import { missingAccountConfig, resolveProfileAccount } from './accounts.js'
import { createBucketMap, isPingModelOffered, type BucketMap, type BucketRow } from './buckets.js'
import { getCatalogModelsForHarness } from './preflight.js'
import { readAgyOfferedModels } from './ping-models.js'
import { readProfilesConfig, type LaunchProfileEntry } from './profiles.js'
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
export const KEEPALIVE_TICK_MS = 30 * 60_000
export const PING_TIMEOUT_MS = 120_000
export const PING_PROMPT = 'ping'
export const PING_SYSTEM_PROMPT = 'Reply with exactly: pong'

export const KEEPALIVE_ALLOWED_KEY = 'usage.keepAlive.allowed'
export const KEEPALIVE_ENABLED_KEY = 'usage.keepAlive.enabled'

// ---------------------------------------------------------------------------
// Decision (pure)

export type PingOutcome =
  | 'ok'
  | 'quota-exhausted'
  | 'auth-required'
  | 'timeout'
  | 'failed'

export type PingRecord = {
  /** Epoch seconds. */
  at: number
  account: string
  bucket: string
  model: string
  outcome: PingOutcome
  pong: boolean
  /** For `quota-exhausted`: epoch seconds the bucket reopens. */
  until?: number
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
  if (blocked) return { action: 'skip', reason: 'quota used up until its reset' }
  if (reading?.exhausted) return { action: 'skip', reason: 'quota used up until its reset' }

  if (reading?.resetsAt) {
    const sliding =
      !reading.usedPercent && reading.resetsAt - reading.observedAt >= WINDOW - 90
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
    return { action: 'skip', reason: '3 pings in 4 hours did not start a window' }
  if (!fresh && !input.afterRead)
    return { action: 'read-first', reason: 'reading older than 30 minutes' }
  return {
    action: 'ping',
    reason: fresh ? 'no window running' : 'no fresh reading',
  }
}

/** The bucket's reading and the account's last read time, from ledger rows. */
export function bucketReading(
  rows: readonly LedgerRow[],
  scope: { harnessKey: string; accountRef: string; bucket: string; model: string },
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
    .reduce<LedgerRow | null>((a, b) => (!a || b.observedAt > a.observedAt ? b : a), null)
  if (!five) {
    return {
      reading: exhausted
        ? { usedPercent: null, resetsAt: null, observedAt: accountReadAt ?? 0, exhausted, dropped: false }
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
export type PingModel = { model: string; effort?: 'low' | 'medium' | 'high' }
export type PingCommand = {
  command: string[]
  env: Record<string, string>
  cwd: string
  timeoutMs: number
}

export const CODEX_INSTRUCTIONS_FILE = 'codex-instructions.md'

const CODEX_DISABLED_FEATURES = [
  'apps', 'plugins', 'hooks', 'shell_tool', 'unified_exec', 'view_image',
  'image_generation', 'multi_agent', 'goals', 'skill_search', 'tool_suggest',
  'browser_use', 'computer_use', 'sleep_tool', 'shell_snapshot',
]
const CODEX_OFF_SETTINGS = [
  'include_permissions_instructions', 'include_environment_context',
  'include_apps_instructions', 'include_collaboration_mode_instructions',
  'skills.include_instructions', 'analytics.enabled',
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
  const effort = ping.effort ?? 'low'
  const base = { cwd: account.workDir, timeoutMs: PING_TIMEOUT_MS }
  if (harness === 'claude') {
    return {
      ...base,
      command: [
        account.binary, '--safe-mode', '--strict-mcp-config', '--tools', '',
        '--system-prompt', PING_SYSTEM_PROMPT, '-p', PING_PROMPT,
        '--model', ping.model, '--effort', effort, '--output-format', 'json',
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
      'exec', '--ephemeral', '--json', '--skip-git-repo-check',
      '--ignore-user-config', '--ignore-rules',
      '-m', ping.model, '-s', 'read-only',
      '-c', `model_reasoning_effort="${effort}"`,
      '-c', 'web_search="disabled"',
      '-c', `model_instructions_file="${join(account.workDir, CODEX_INSTRUCTIONS_FILE)}"`,
      '-c', 'project_doc_max_bytes=0',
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
        account.binary, '-p', PING_PROMPT, '--model', ping.model,
        ...(options.withoutAgent ? [] : ['--agent', 'ping']),
        '--print-timeout', '100s', '--output-format', 'json',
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
  await writeFile(join(workDir, CODEX_INSTRUCTIONS_FILE), `${PING_SYSTEM_PROMPT}\n`)
  await writeFile(
    join(agent, 'agent.md'),
    `---\nname: ping\ndescription: Replies pong\nmainAgent: true\nsubagent: false\ninheritMcp: false\ntools: []\n---\n\n# System Prompt\n\n${PING_SYSTEM_PROMPT}\n`
  )
}

// ---------------------------------------------------------------------------
// Stored pings

export type KeepAliveFile = { pings: Record<string, PingRecord[]> }
export const keepAlivePath = (stateDir: string) => join(stateDir, 'keepalive.json')
export const pingKey = (account: string, bucket: string) => `${account}|${bucket}`

export async function readKeepAliveFile(stateDir: string): Promise<KeepAliveFile> {
  try {
    const raw: unknown = JSON.parse(await readFile(keepAlivePath(stateDir), 'utf8'))
    const pings = (raw as KeepAliveFile | null)?.pings
    if (pings && typeof pings === 'object' && !Array.isArray(pings))
      return { pings: Object.fromEntries(
        Object.entries(pings).filter(([, list]) => Array.isArray(list))
      ) }
  } catch {
    // Missing or damaged: start empty.
  }
  return { pings: {} }
}

export async function appendPing(stateDir: string, record: PingRecord): Promise<void> {
  const file = await readKeepAliveFile(stateDir)
  const key = pingKey(record.account, record.bucket)
  file.pings[key] = [...(file.pings[key] ?? []), record].slice(-KEEP_RECORDS)
  await mkdir(stateDir, { recursive: true, mode: 0o700 })
  const pending = `${keepAlivePath(stateDir)}.${process.pid}.tmp`
  await writeFile(pending, JSON.stringify(file, null, 2), { mode: 0o600 })
  await rename(pending, keepAlivePath(stateDir))
}

// ---------------------------------------------------------------------------
// Accounts

export type KeepAliveAccount = {
  /** Profile name used to read this account's usage. */
  name: string
  harness: string
  accountRef: string
  /** Masked name when known, else harness and plan. */
  display: string
  status: 'active' | 'exhausted' | 'suspended' | 'disabled'
  env: Record<string, string>
  profile: LaunchProfileEntry
}

/** One entry per subscription this machine can reach, from launch profiles. */
export async function listKeepAliveAccounts(
  host: HostEnvironment,
  buckets: BucketMap = createBucketMap()
): Promise<KeepAliveAccount[]> {
  const pingable = new Set(buckets.rows().filter((row) => row.ping).map((row) => row.harness))
  const found = new Map<string, KeepAliveAccount>()
  const { profiles } = await readProfilesConfig(host)
  for (const [name, profile] of Object.entries(profiles)) {
    if (!pingable.has(profile.harness) || profile.runtime === 't3') continue
    if (await missingAccountConfig(host, profile)) continue
    const env = profileEnvironment(profile, host.homeDir)
    const resolved = await resolveProfileAccount(host, { ...profile, env }, { readOnly: true })
    const key = `${profile.harness}|${resolved.accountRef}`
    if (found.has(key)) continue
    const plan = resolved.account?.planLabel
    found.set(key, {
      name,
      harness: profile.harness,
      accountRef: resolved.accountRef,
      display: [resolved.label, plan].filter(Boolean).join(' '),
      status: resolved.account?.status ?? 'active',
      env,
      profile,
    })
  }
  return [...found.values()]
}

/** Bucket rows to ping for a harness: first row per bucket wins (overrides first). */
export function pingRows(buckets: BucketMap, harness: string): BucketRow[] {
  const seen = new Set<string>()
  return buckets.rows().filter((row) => {
    if (row.harness !== harness || !row.ping || seen.has(row.bucket)) return false
    seen.add(row.bucket)
    return true
  })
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
  /** Which accounts this machine may read now; null when the server cannot be asked. */
  lease?: (accountRefs: string[]) => Promise<Set<string> | null>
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
    return { outcome: 'quota-exhausted', pong: false, until: parsed.resetsAt ?? now + 3600 }
  if (parsed.class === 'auth') return { outcome: 'auth-required', pong: false }
  if (result.exitCode === 0) return { outcome: 'ok', pong }
  return { outcome: 'failed', pong: false }
}

/** One pass: decide for each active account and bucket, ping where needed. */
export async function runKeepAliveTick(deps: KeepAliveDeps): Promise<KeepAliveTickResult> {
  const prefs = await deps.preferences().catch(() => ({ allowed: false, enabled: false }))
  const result: KeepAliveTickResult = { enabled: prefs.allowed && prefs.enabled, entries: [] }
  if (!result.enabled) return result
  const accounts = (await deps.accounts()).filter((a) => a.status === 'active')
  if (!accounts.length) return result
  const leased = await deps.lease?.(accounts.map((a) => a.accountRef)).catch(() => null)
  const workDir = join(deps.stateDir, 'keepalive-work')
  await prepareKeepAliveWorkDir(workDir)
  for (const account of accounts) {
    // Another machine holds this subscription's lease: it pings, this one does not.
    if (leased && !leased.has(account.accountRef)) continue
    const rows = pingRows(deps.buckets, account.harness)
    if (!rows.length) continue
    const offered = await deps.offeredModels(account).catch(() => null)
    let reread = false
    for (const row of rows) {
      const ping = row.ping!
      if (!offered || !isPingModelOffered(row, offered)) {
        deps.log?.(`Keep-alive: ${account.display} ${row.bucket}: ping model ${ping.model} not offered, skipped`)
        continue
      }
      const key = pingKey(account.accountRef, row.bucket)
      const decide = async (afterRead: boolean) => {
        const history = (await readKeepAliveFile(deps.stateDir)).pings[key] ?? []
        const now = deps.now()
        const { reading, accountReadAt } = bucketReading(
          await deps.readLedger().catch(() => []),
          { harnessKey: account.harness, accountRef: account.accountRef, bucket: row.bucket, model: ping.model },
          now
        )
        return decideKeepAlive({ reading, accountReadAt, pings: history, now, afterRead })
      }
      let decision = await decide(reread)
      if (decision.action === 'read-first') {
        if (!reread) {
          reread = true
          await deps.readAccount(account).catch(() => undefined)
        }
        decision = await decide(true)
      }
      const entry: KeepAliveTickResult['entries'][number] = {
        account: account.accountRef, bucket: row.bucket, decision,
      }
      result.entries.push(entry)
      if (decision.action !== 'ping') continue
      const attempt = (withoutAgent: boolean) => {
        const built = buildPingCommand(
          account.harness,
          { binary: binaryOf(account.harness), env: account.env, workDir },
          ping,
          { withoutAgent }
        )
        return deps.run(built.command, {
          env: built.env, timeoutMs: built.timeoutMs, cwd: built.cwd,
        })
      }
      let run = await attempt(false)
      // Only a rejected agent name spent no tokens: retry with the default agent.
      if (account.harness === 'agy' && run.exitCode !== 0 && /unknown agent/i.test(`${run.stdout}${run.stderr}`))
        run = await attempt(true)
      const at = deps.now()
      const outcome = outcomeOf(run, account, ping.model, at, deps.buckets)
      await appendPing(deps.stateDir, {
        at, account: account.accountRef, bucket: row.bucket, model: ping.model, ...outcome,
      })
      entry.outcome = outcome.outcome
      deps.log?.(`Keep-alive: ${account.display} ${row.bucket} ${ping.model}: ${outcome.outcome}`)
      // Let the next reading show the new window.
      await deps.readAccount(account).catch(() => undefined)
    }
  }
  return result
}

/** The decisions now, without pinging or reading: for `eight76 keepalive status`. */
export type KeepAliveStatusRow = {
  account: string
  accountRef: string
  harness: string
  bucket: string
  accountStatus: KeepAliveAccount['status']
  decision: KeepAliveDecision
  lastPing: Pick<PingRecord, 'at' | 'outcome' | 'pong' | 'model'> | null
}

export async function keepAliveStatus(
  deps: Pick<KeepAliveDeps, 'now' | 'stateDir' | 'buckets' | 'accounts' | 'readLedger' | 'offeredModels'>
): Promise<KeepAliveStatusRow[]> {
  const rows: KeepAliveStatusRow[] = []
  const stored = await readKeepAliveFile(deps.stateDir)
  const ledger = await deps.readLedger().catch(() => [])
  for (const account of await deps.accounts()) {
    const offered = await deps.offeredModels(account).catch(() => null)
    for (const row of pingRows(deps.buckets, account.harness)) {
      const history = stored.pings[pingKey(account.accountRef, row.bucket)] ?? []
      const last = history.reduce<PingRecord | null>((a, b) => (!a || b.at > a.at ? b : a), null)
      const now = deps.now()
      const { reading, accountReadAt } = bucketReading(
        ledger,
        { harnessKey: account.harness, accountRef: account.accountRef, bucket: row.bucket, model: row.ping!.model },
        now
      )
      const decision: KeepAliveDecision =
        account.status !== 'active'
          ? { action: 'skip', reason: `account ${account.status}` }
          : !offered || !isPingModelOffered(row, offered)
            ? { action: 'skip', reason: `ping model ${row.ping!.model} not offered` }
            : decideKeepAlive({ reading, accountReadAt, pings: history, now })
      rows.push({
        account: account.display, accountRef: account.accountRef, harness: account.harness,
        bucket: row.bucket, accountStatus: account.status, decision,
        lastPing: last ? { at: last.at, outcome: last.outcome, pong: last.pong, model: last.model } : null,
      })
    }
  }
  return rows
}

/** The offered models: agy lists them per account (cached a day); others use the catalog. */
export function defaultOfferedModels(stateDir: string, now: () => number) {
  return async (account: KeepAliveAccount): Promise<string[] | null> => {
    if (account.harness === 'agy')
      return readAgyOfferedModels({
        stateDir, accountRef: account.accountRef, env: { ...process.env, ...account.env },
        now: now() * 1000,
      })
    return getCatalogModelsForHarness(account.harness as never)
  }
}
