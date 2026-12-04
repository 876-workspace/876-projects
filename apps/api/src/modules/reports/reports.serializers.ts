import {
  fromDbUnixSeconds,
  nullableFromDbUnixSeconds,
} from '../../platform/timestamps.js'
import type { ReportPeriod } from './reports.schemas.js'

type Timestamp = bigint | number

export type CapacityRow = {
  id: string
  tenantId: string
  userId: string
  minutesPerWeek: number
  effectiveFrom: Timestamp
  effectiveTo: Timestamp | null
  deletedAt: Timestamp | null
  deletedBy: string | null
  deletionReason: string | null
  createdAt: Timestamp
  updatedAt: Timestamp
}

export type ReportProjectRow = {
  id: string
  tenantId: string
  name: string
  key: string
  archivedAt: Timestamp | null
}

export type ReportTimeEntryRow = {
  id: string
  tenantId: string
  projectId: string
  issueId: string | null
  userId: string
  startedAt: Timestamp
  durationMinutes: number | null
  billable: boolean
  deletedAt: Timestamp | null
}

export type ReportBudgetRow = {
  id: string
  tenantId: string
  projectId: string
  scope: string
  amountMinor: number | null
  hours: number | null
  thresholdPercent: number
}

export type ReportRateRow = {
  id: string
  tenantId: string
  projectId: string | null
  userId: string | null
  scope: string
  billRateMinor: number
  costRateMinor: number
  effectiveFrom: Timestamp | null
  effectiveTo: Timestamp | null
}

export type ReportBillingRow = {
  projectId: string
  currency: string
}

export type CountRow = { key: string; label: string; count: number }

export type ProjectHealth = 'on-track' | 'at-risk' | 'off-track' | 'unknown'

export type SerializedCapacity = {
  object: 'projects.member-capacity'
  id: string
  tenantId: string
  userId: string
  minutesPerWeek: number
  effectiveFrom: number
  effectiveTo: number | null
  createdAt: number
  updatedAt: number
}

export type SerializedCapacityTombstone = {
  object: 'projects.member-capacity'
  id: string
  deleted: true
}

export function serializeCapacity(row: CapacityRow): SerializedCapacity {
  return {
    object: 'projects.member-capacity',
    id: row.id,
    tenantId: row.tenantId,
    userId: row.userId,
    minutesPerWeek: row.minutesPerWeek,
    effectiveFrom: fromDbUnixSeconds(row.effectiveFrom),
    effectiveTo: nullableFromDbUnixSeconds(row.effectiveTo),
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}

export function isDeletedRow(row: { deletedAt: Timestamp | null }): boolean {
  return row.deletedAt !== null && row.deletedAt !== undefined
}

export function countBy(
  keys: string[],
  labels: Map<string, string>
): CountRow[] {
  const counts = new Map<string, number>()
  for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1)
  return [...counts.entries()]
    .map(([key, count]) => ({ key, label: labels.get(key) ?? key, count }))
    .sort((left, right) =>
      right.count === left.count
        ? left.key.localeCompare(right.key)
        : right.count - left.count
    )
}

export function classifyHealth(input: {
  openItems: number
  overdue: number
  budgetConsumedPercent: number | null
  budgetOverThreshold: boolean
  budgetOverBudget: boolean
}): ProjectHealth {
  if (input.openItems === 0 && input.budgetConsumedPercent === null)
    return 'unknown'
  if (
    (input.openItems > 0 && input.overdue / input.openItems > 0.2) ||
    input.budgetOverBudget
  )
    return 'off-track'
  if (input.overdue > 0 || input.budgetOverThreshold) return 'at-risk'
  return 'on-track'
}

const SECONDS_PER_WEEK = 604800

export function capacityMinutesForPeriod(
  minutesPerWeek: number,
  period: ReportPeriod
): number {
  return Math.round(
    (minutesPerWeek * (period.to - period.from)) / SECONDS_PER_WEEK
  )
}

export function utilisationPercentFor(
  loggedMinutes: number,
  capacityMinutes: number | null
): number | null {
  if (capacityMinutes === null || capacityMinutes <= 0) return null
  return Math.round((loggedMinutes * 100) / capacityMinutes)
}

export function capacityEffectiveAt(
  rows: CapacityRow[],
  userId: string,
  at: number
): CapacityRow | null {
  for (const row of rows) {
    if (row.userId !== userId || isDeletedRow(row)) continue
    const from = Number(row.effectiveFrom)
    const to =
      row.effectiveTo === null || row.effectiveTo === undefined
        ? null
        : Number(row.effectiveTo)
    if (from <= at && (to === null || at < to)) return row
  }
  return null
}

export function rangesOverlap(
  left: { effectiveFrom: number; effectiveTo: number | null },
  right: { effectiveFrom: number; effectiveTo: number | null }
): boolean {
  const leftTo = left.effectiveTo ?? Number.POSITIVE_INFINITY
  const rightTo = right.effectiveTo ?? Number.POSITIVE_INFINITY
  return left.effectiveFrom < rightTo && right.effectiveFrom < leftTo
}

const CSV_FORMULA_LEAD = new Set(['=', '+', '-', '@'])

function isPlainNumberText(value: string): boolean {
  return /^-?\d+(\.\d+)?$/.test(value)
}

export function guardCsvCell(value: string): string {
  if (value.length === 0) return value
  const trimmed = value.trimStart()
  const unsafeControl = /^[\t\r\n]/.test(value)
  if (
    !unsafeControl &&
    (!CSV_FORMULA_LEAD.has(trimmed.charAt(0)) || isPlainNumberText(value))
  )
    return value
  return `'${value}`
}

export function escapeCsvCell(value: string): string {
  const guarded = guardCsvCell(value)
  if (
    guarded.includes(',') ||
    guarded.includes('"') ||
    guarded.includes('\n') ||
    guarded.includes('\r')
  )
    return `"${guarded.replaceAll('"', '""')}"`
  return guarded
}

function csvCell(value: string | number | null): string {
  if (value === null || value === undefined) return ''
  return escapeCsvCell(String(value))
}

export function toCsv(
  headers: string[],
  rows: Array<Array<string | number | null>>
): string {
  const lines = [
    headers.map((header) => escapeCsvCell(header)).join(','),
    ...rows.map((row) => row.map(csvCell).join(',')),
  ]
  return `${lines.join('\r\n')}\r\n`
}

export type DeliveryMetricFigure = {
  value: number | null
  sampleSize: number
  reason: string | null
}

export type DeliveryWeeklyPoint = {
  weekStart: number
  deployments: number
  failures: number
}

export type DeliveryMetrics = {
  deploymentFrequency: DeliveryMetricFigure
  leadTimeSeconds: DeliveryMetricFigure
  changeFailureRate: DeliveryMetricFigure
  timeToRestoreSeconds: DeliveryMetricFigure
  weeklySeries: DeliveryWeeklyPoint[]
}

export type DeliveryReportUnitRow = {
  id: string
  projectId: string
  tagPrefix: string
  packageName: string | null
}

export type DeliveryDeploymentRow = {
  id: string
  releaseId: string
  releaseUnitId: string
  projectId: string
  environment: string
  status: string
  startedAt: bigint | number
  finishedAt: bigint | number | null
}

export type DeliveryChangeEntryRow = {
  id: string
  releaseId: string
  createdAt: bigint | number
  mergedAt: bigint | number | null
}

export type DeliveryRegressionBugRow = {
  id: string
  introducedInReleaseId: string
  createdAt: bigint | number
}
