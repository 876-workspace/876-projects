import type { PricedEntryInput, RateInput } from '../../finance/index.js'
import type {
  ReportRateRow,
  ReportTimeEntryRow,
} from '../reports.serializers.js'

const seconds = (value: bigint | number | null) =>
  value === null ? null : Number(value)

export function toRateInput(row: ReportRateRow): RateInput {
  return {
    id: row.id,
    scope: row.scope as RateInput['scope'],
    projectId: row.projectId,
    userId: row.userId,
    billRateMinor: row.billRateMinor,
    costRateMinor: row.costRateMinor,
    effectiveFrom: seconds(row.effectiveFrom),
    effectiveTo: seconds(row.effectiveTo),
  }
}

export function entryInputFor(entry: ReportTimeEntryRow): PricedEntryInput {
  return {
    minutes: entry.durationMinutes ?? 0,
    billable: entry.billable,
    projectId: entry.projectId,
    userId: entry.userId,
    startedAt: Number(entry.startedAt),
  }
}
