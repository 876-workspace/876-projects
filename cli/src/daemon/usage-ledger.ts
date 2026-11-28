import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import type {
  LimitConfidence,
  LimitProvenance,
  LimitState,
} from '@876/projects'
import type { AgentRouteHealth } from '@876/projects/route-health'

/** A reading older than this is stale: it no longer tells whether quota is left. */
export const LEDGER_STALE_SECONDS = 30 * 60
/** An `available` reading this young answers without asking again. */
export const LEDGER_FRESH_SECONDS = 10 * 60
/** API reads are reused for this long. */
export const LEDGER_API_CACHE_MS = 30_000
const PENDING_MAX = 500

export type LedgerRow = {
  harnessKey: string
  accountRef: string
  bucket: string
  windowKind: string
  /** Null when the window was inferred from a reset time, not reported. */
  windowMinutes: number | null
  scope: string
  rawId: string | null
  /** A model inside the bucket this window covers (`fable`), when it is per model. */
  scopeModel: string | null
  unit: string | null
  used: number | null
  limit: number | null
  state: LimitState
  provenance: LimitProvenance
  confidence: LimitConfidence
  usedPercent: number | null
  resetsAt: number | null
  observedAt: number
}

export type LedgerRowInput = Omit<
  LedgerRow,
  'scope' | 'rawId' | 'unit' | 'used' | 'limit' | 'confidence'
> & {
  scope?: string
  rawId?: string | null
  unit?: string | null
  used?: number | null
  limit?: number | null
  confidence?: LimitConfidence
}

export function normalizeLedgerRow(row: LedgerRowInput): LedgerRow {
  return {
    ...row,
    scope: row.scope ?? 'account',
    rawId: row.rawId ?? null,
    unit: row.unit ?? null,
    used: row.used ?? null,
    limit: row.limit ?? null,
    confidence: row.confidence ?? 'medium',
  }
}

export const rowKey = (row: LedgerRow): string =>
  JSON.stringify([
    row.harnessKey,
    row.accountRef,
    row.bucket,
    row.windowKind,
    row.scopeModel ?? '',
  ])

/** The newest reading per key wins. */
export function mergeRows(
  ...sets: ReadonlyArray<readonly LedgerRow[]>
): LedgerRow[] {
  const merged = new Map<string, LedgerRow>()
  for (const set of sets)
    for (const row of set) {
      const known = merged.get(rowKey(row))
      if (!known || row.observedAt >= known.observedAt)
        merged.set(rowKey(row), row)
    }
  return [...merged.values()]
}

export type BucketStatus = {
  /** `presumed-available`: an exhausted reading whose reset time has passed. */
  state: 'available' | 'exhausted' | 'presumed-available' | 'unknown'
  /** No reader or probe is needed: a young `available`, or an exhaustion with a future reset. */
  settled: boolean
  resetsAt: number | null
  windowKind: string | null
  /** The window was inferred from a reset time, so it is shown with `~`. */
  windowInferred: boolean
  usedPercent: number | null
  provenance: LimitProvenance | null
  observedAt: number | null
}

const UNKNOWN: BucketStatus = {
  state: 'unknown',
  settled: false,
  resetsAt: null,
  windowKind: null,
  windowInferred: false,
  usedPercent: null,
  provenance: null,
  observedAt: null,
}

const inferred = (row: LedgerRow) =>
  row.windowMinutes === null && row.provenance !== 'manual'

/** Rows a harness reported or a reader took from the harness's own quota view. */
export const isLiveReading = (row: LedgerRow) =>
  row.provenance === 'reader' ||
  row.provenance === 'reported' ||
  row.provenance === 't3'

/** Rows that guess a window: an error's text, a deduction, or a probe that named none. */
export const isEstimate = (row: LedgerRow) =>
  row.provenance === 'error' ||
  row.provenance === 'inferred' ||
  (row.provenance === 'probed' && row.windowMinutes === null)

/** The state of one account's bucket for a model, from every window the ledger holds. */
export function bucketStatus(
  rows: readonly LedgerRow[],
  scope: {
    harnessKey: string
    accountRef: string
    bucket: string
    model?: string | null
  },
  now: number
): BucketStatus {
  const model = (scope.model ?? '').toLowerCase()
  const relevant = rows.filter(
    (row) =>
      row.harnessKey === scope.harnessKey &&
      row.accountRef === scope.accountRef &&
      row.bucket === scope.bucket &&
      (row.scopeModel === null || model.includes(row.scopeModel.toLowerCase()))
  )
  // A live reading of the bucket outranks any estimate made before it: an
  // error's own text, or a probe's, only guessed which window was spent.
  const newestLive = relevant
    .filter(isLiveReading)
    .reduce((latest, row) => Math.max(latest, row.observedAt), -Infinity)
  const current = relevant.filter(
    (row) => !(isEstimate(row) && row.observedAt < newestLive)
  )
  if (!current.length) return UNKNOWN
  return statusOf(current, now)
}

function statusOf(relevant: readonly LedgerRow[], now: number): BucketStatus {
  // A newer reading of the same window supersedes an older exhaustion.
  const superseded = (row: LedgerRow) =>
    relevant.some(
      (other) =>
        other.state === 'available' &&
        other.windowKind === row.windowKind &&
        other.observedAt > row.observedAt
    )
  const current = relevant.filter(
    (row) => !(row.state === 'exhausted' && superseded(row))
  )
  const exhausted = current.filter((row) => row.state === 'exhausted')
  const active = exhausted.filter((row) =>
    row.resetsAt === null
      ? now - row.observedAt < LEDGER_STALE_SECONDS
      : row.resetsAt > now
  )
  if (active.length) {
    // Blocked until the last window to reopen does.
    const last = active.reduce((a, b) =>
      (b.resetsAt ?? Infinity) > (a.resetsAt ?? Infinity) ? b : a
    )
    return {
      state: 'exhausted',
      settled: true,
      resetsAt: last.resetsAt,
      windowKind: last.windowKind,
      windowInferred: inferred(last),
      usedPercent: last.usedPercent,
      provenance: last.provenance,
      observedAt: last.observedAt,
    }
  }
  const newest = current.reduce((a, b) => (b.observedAt > a.observedAt ? b : a))
  if (exhausted.some((row) => row.resetsAt !== null && row.resetsAt <= now))
    return {
      state: 'presumed-available',
      settled: true,
      resetsAt: null,
      windowKind: null,
      windowInferred: false,
      usedPercent: null,
      provenance: 'inferred',
      observedAt: newest.observedAt,
    }
  const age = now - newest.observedAt
  if (exhausted.length) return UNKNOWN
  if (age > LEDGER_STALE_SECONDS) return UNKNOWN
  const tightest = current.reduce((a, b) =>
    (b.usedPercent ?? -1) > (a.usedPercent ?? -1) ? b : a
  )
  return {
    state: 'available',
    settled: age <= LEDGER_FRESH_SECONDS,
    resetsAt: tightest.resetsAt,
    windowKind: tightest.windowKind,
    windowInferred: inferred(tightest),
    usedPercent: tightest.usedPercent,
    provenance: newest.provenance,
    observedAt: newest.observedAt,
  }
}

type CacheFile = { rows: LedgerRow[]; pending: LedgerRow[]; routes: AgentRouteHealth[]; routePending: AgentRouteHealth[]; remoteReadAt: number | null; remoteAvailable: boolean }

export type UsageLedgerOptions = {
  homeDir: string
  /** Readings the shared ledger holds, or null when it cannot be reached. */
  readRemote?: () => Promise<LedgerRow[] | null>
  /** Posts readings to the shared ledger; false leaves them in the outbox. */
  writeRemote?: (rows: LedgerRow[]) => Promise<boolean>
  writeRouteRemote?: (route: AgentRouteHealth) => Promise<boolean>
  now?: () => number
}

/**
 * The usage ledger as this machine sees it: a local cache at
 * `~/.876/daemon/usage.json`, the shared rows read from the API (reused for
 * 30 s) and an outbox of readings the API has not accepted yet.
 */
export class UsageLedger {
  private static writes = new Map<string, Promise<void>>()
  remoteAvailable = false

  constructor(private readonly options: UsageLedgerOptions) {}

  private get file() {
    return join(this.options.homeDir, '.876', 'daemon', 'usage.json')
  }

  private now() {
    return this.options.now?.() ?? Date.now()
  }

  private async load(): Promise<CacheFile> {
    try {
      const parsed = JSON.parse(await readFile(this.file, 'utf8')) as Partial<CacheFile>
      return {
        rows: Array.isArray(parsed.rows) ? parsed.rows.map(normalizeLedgerRow) : [],
        pending: Array.isArray(parsed.pending) ? parsed.pending.map(normalizeLedgerRow) : [],
        routes: Array.isArray(parsed.routes) ? parsed.routes : [],
        routePending: Array.isArray(parsed.routePending) ? parsed.routePending : [],
        remoteReadAt: typeof parsed.remoteReadAt === 'number' ? parsed.remoteReadAt : null,
        remoteAvailable: parsed.remoteAvailable === true,
      }
    } catch {
      return { rows: [], pending: [], routes: [], routePending: [], remoteReadAt: null, remoteAvailable: false }
    }
  }

  private async save(cache: CacheFile): Promise<void> {
    await mkdir(dirname(this.file), { recursive: true, mode: 0o700 })
    const tmp = `${this.file}.${process.pid}.tmp`
    await writeFile(tmp, JSON.stringify(cache), { mode: 0o600 })
    await rename(tmp, this.file)
  }

  /** Serializes cache writes so concurrent callers never lose a reading. */
  private serialized<T>(work: () => Promise<T>): Promise<T> {
    const run = (UsageLedger.writes.get(this.file) ?? Promise.resolve()).then(work)
    const settled = run.then(
      () => undefined,
      () => undefined
    )
    UsageLedger.writes.set(this.file, settled)
    return run
  }

  private async flush(cache: CacheFile): Promise<CacheFile> {
    if (this.options.writeRouteRemote) {
      const pending: AgentRouteHealth[] = []
      for (const route of cache.routePending)
        if (!(await this.options.writeRouteRemote(route).catch(() => false))) pending.push(route)
      cache = { ...cache, routePending: pending }
    }
    if (!cache.pending.length || !this.options.writeRemote) return cache
    const sent = await this.options.writeRemote(cache.pending).catch(() => false)
    return sent ? { ...cache, pending: [] } : cache
  }

  /** Every reading this machine can see; the newest per key wins. */
  async read(refresh = false): Promise<LedgerRow[]> {
    return this.serialized(async () => {
      let cache = await this.load()
      if (this.options.readRemote && (refresh || cache.remoteReadAt === null || this.now() - cache.remoteReadAt >= LEDGER_API_CACHE_MS)) {
        const remote = await this.options.readRemote().catch(() => null)
        const normalizedRemote = (remote ?? []).map(normalizeLedgerRow)
        cache = { ...cache, rows: mergeRows(cache.rows, normalizedRemote), remoteReadAt: this.now(), remoteAvailable: remote !== null }
      }
      this.remoteAvailable = !!this.options.readRemote && cache.remoteAvailable
      cache = await this.flush(cache)
      const rows = mergeRows(cache.rows, cache.pending)
      await this.save({ ...cache, rows })
      return rows
    })
  }

  /** Records readings locally at once and queues them for the shared ledger. */
  async record(rows: readonly LedgerRowInput[]): Promise<void> {
    if (!rows.length) return
    const normalized = rows.map(normalizeLedgerRow)
    await this.serialized(async () => {
      const cache = await this.load()
      const pending = mergeRows(cache.pending, normalized).slice(-PENDING_MAX)
      const flushed = await this.flush({
        ...cache,
        rows: mergeRows(cache.rows, normalized),
        pending,
      })
      await this.save(flushed)
    })
  }

  async routes(): Promise<AgentRouteHealth[]> {
    return this.serialized(async () => (await this.load()).routes)
  }

  /** Auth suspensions have no expiry and survive API outages and daemon restarts. */
  async recordRoute(route: AgentRouteHealth): Promise<void> {
    await this.serialized(async () => {
      const cache = await this.load()
      const replace = (rows: AgentRouteHealth[]) => [...rows.filter((row) => row.scopeKey !== route.scopeKey), route].slice(-PENDING_MAX)
      await this.save(await this.flush({ ...cache, routes: replace(cache.routes), routePending: replace(cache.routePending) }))
    })
  }
}
