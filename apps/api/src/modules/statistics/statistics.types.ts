import type {
  MetricScope,
  PeriodBucket,
  ReportPeriod,
} from '@876/projects/metrics'

/** What the caller may read, when it may not read everything. `null` means unrestricted. */
export type ReadAccess = {
  projectIds: readonly string[]
  /** Workspace records that belong to no Project. */
  allowShared: boolean
  /** Teams whose team-only records the caller may read; `undefined` for no Team filter. */
  teamIds: readonly string[] | undefined
}

export type CalcInput = {
  tenantId: string
  scope: MetricScope
  access: ReadAccess | null
  now: number
  /** Flow metrics only. */
  window: ReportPeriod | null
  /** Flow metrics with a series only. */
  spine: readonly PeriodBucket[] | null
  breakdown: string | null
  limit: number
  filters: Readonly<Record<string, string>>
}

export type CalcBreakdownRow = {
  key: string
  label: string
  value: number | string
}

export type CalcGroupResult = {
  currency: string | null
  value: number | string
  /** One value per spine bucket, in spine order; `null` leaves a bucket out. */
  series: (number | string | null)[] | null
  breakdown: CalcBreakdownRow[] | null
}

export type CalcResult = {
  value: number | string
  currency?: string | null
  /** One value per spine bucket, in spine order; `null` leaves a bucket out. */
  series: (number | string | null)[] | null
  breakdown: CalcBreakdownRow[] | null
  /** Multi-currency money metrics return one group per currency. */
  groups?: CalcGroupResult[]
}

export type MetricRunner = (input: CalcInput) => Promise<CalcResult>

/** Thrown by a runner when a metric cannot be calculated for a known reason. */
export class MetricUnavailableError extends Error {
  constructor(
    readonly code: string,
    message: string
  ) {
    super(message)
    this.name = 'MetricUnavailableError'
  }
}
