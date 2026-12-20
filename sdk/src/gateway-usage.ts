import type { FleetAccount } from './machines.js'
import {
  decimalDifference,
  usageWindowStatus,
  type UsageLimitReading,
} from './usage-ledger.js'

/** The ledger's `rawId` for each reading the Vercel AI Gateway reader writes. */
const GATEWAY_RAW_IDS = {
  window: 'vercel-gateway:window',
  monthly: 'vercel-gateway:pass',
  balance: 'vercel-gateway:balance',
  total: 'vercel-gateway:total',
} as const

export type GatewayUsageRowKind = keyof typeof GATEWAY_RAW_IDS

/** `fresh`, `stale` and `unreadable` as for every reading; `needs-verification` once the reset has passed. */
export type GatewayUsageRowStatus =
  | 'fresh'
  | 'stale'
  | 'unreadable'
  | 'needs-verification'

export type GatewayUsageRow = {
  kind: GatewayUsageRowKind
  /** `5-hour usage`, `24-hour usage`, `N-minute usage`, `Monthly allowance`, `Gateway credit balance`, `Total reported usage`. */
  title: string
  /** Used over limit, unrounded; null when the row has no limit. */
  usedPercent: number | null
  /** USD left: limit minus used, or the credit balance itself. */
  remaining: number | null
  used: number | null
  limit: number | null
  resetsAt: number | null
  /** When the gateway produced the reading. */
  observedAt: number
  status: GatewayUsageRowStatus
  exhausted: boolean
  /**
   * An allowance row (window or monthly) the gateway gave a limit without what
   * was used, or the reverse. Its percent and what is left are not known.
   */
  unknown: boolean
}

export type GatewayUsageState =
  | 'available'
  | 'exhausted'
  | 'needs-verification'
  | 'unreadable'
  | 'stale'

/** What the Vercel AI Gateway card shows for one account. */
export type GatewayUsageCard = {
  title: 'Vercel AI Gateway'
  /** The account's own name; each key is its own account. */
  accountName: string
  /** `Token Pass` when the response carried a pass, else `AI Gateway credits`. */
  label: 'Token Pass' | 'AI Gateway credits'
  state: GatewayUsageState
  rows: GatewayUsageRow[]
  /** When the newest reading was taken; null with no rows. */
  syncedAt: number | null
}

const ROW_ORDER: GatewayUsageRowKind[] = ['window', 'monthly', 'balance', 'total']

/** The window row's name from its length in minutes: `5-hour`, `24-hour`, else `N-minute`. */
export function gatewayWindowTitle(windowMinutes: number | null): string {
  if (windowMinutes === null || windowMinutes <= 0) return 'Window usage'
  if (windowMinutes === 300 || windowMinutes === 1440)
    return `${windowMinutes / 60}-hour usage`
  return `${windowMinutes}-minute usage`
}

function kindOf(reading: UsageLimitReading): GatewayUsageRowKind | null {
  return (
    (Object.keys(GATEWAY_RAW_IDS) as GatewayUsageRowKind[]).find(
      (kind) => GATEWAY_RAW_IDS[kind] === reading.rawId
    ) ?? null
  )
}

function titleOf(kind: GatewayUsageRowKind, reading: UsageLimitReading): string {
  switch (kind) {
    case 'window':
      return gatewayWindowTitle(reading.windowMinutes)
    case 'monthly':
      return 'Monthly allowance'
    case 'balance':
      return 'Gateway credit balance'
    case 'total':
      return 'Total reported usage'
  }
}

function rowOf(
  kind: GatewayUsageRowKind,
  reading: UsageLimitReading,
  now: number
): GatewayUsageRow {
  const { status } = usageWindowStatus(reading, now)
  // A passed reset says nothing of the new window: read again, never assume a refill.
  const expired = reading.resetsAt !== null && reading.resetsAt <= now
  const { used, limit } = reading
  return {
    kind,
    title: titleOf(kind, reading),
    usedPercent: kind === 'balance' || kind === 'total' ? null : reading.usedPercent,
    remaining:
      kind === 'balance'
        ? limit
        : kind === 'total'
          ? null
          : used !== null && limit !== null
            ? Math.max(0, decimalDifference(limit, used) ?? 0)
            : null,
    used,
    limit: kind === 'balance' ? null : limit,
    resetsAt: reading.resetsAt,
    observedAt: reading.observedAt,
    status: expired ? 'needs-verification' : status,
    exhausted: !expired && reading.state === 'exhausted',
    unknown:
      (kind === 'window' || kind === 'monthly') &&
      reading.state !== 'exhausted' &&
      (used === null || limit === null),
  }
}

/**
 * The Vercel AI Gateway card for an account, or null when none of its readings
 * came from the gateway reader. The window, the monthly allowance, the credit
 * balance and the total reported usage stay four rows; nothing is summed.
 */
export function gatewayUsageCard(
  account: Pick<FleetAccount, 'windows' | 'label' | 'displayName'>,
  now: number
): GatewayUsageCard | null {
  // One row per kind: the newest reading, so a superseded window never shows beside the current one.
  const newest = new Map<GatewayUsageRowKind, UsageLimitReading>()
  for (const reading of account.windows) {
    if (reading.cleared) continue
    const kind = kindOf(reading)
    if (!kind) continue
    const held = newest.get(kind)
    if (!held || reading.observedAt > held.observedAt) newest.set(kind, reading)
  }
  const rows = [...newest].map(([kind, reading]) => rowOf(kind, reading, now))
    .sort((a, b) => ROW_ORDER.indexOf(a.kind) - ROW_ORDER.indexOf(b.kind))
  if (rows.length === 0) return null
  const allowances = rows.filter(
    (row) => row.kind === 'window' || row.kind === 'monthly'
  )
  const state: GatewayUsageState = allowances.some((row) => row.exhausted)
    ? 'exhausted'
    : rows.some((row) => row.status === 'needs-verification') ||
        allowances.some((row) => row.unknown)
      ? 'needs-verification'
      : rows.some((row) => row.status === 'unreadable')
        ? 'unreadable'
        : rows.some((row) => row.status === 'stale')
          ? 'stale'
          : 'available'
  return {
    title: 'Vercel AI Gateway',
    accountName: account.displayName || account.label,
    label: allowances.length > 0 ? 'Token Pass' : 'AI Gateway credits',
    state,
    rows,
    syncedAt: Math.max(...rows.map((row) => row.observedAt)),
  }
}
