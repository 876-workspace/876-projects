import { fromDbUnixSeconds } from '../../platform/timestamps.js'

export type ImportJobRow = {
  id: string
  tenantId: string
  source: string
  projectId: string | null
  status: string
  rowCount: number
  successCount: number
  failureCount: number
  contentHash: string
  bundle: unknown
  preview: unknown
  unmappedFields: unknown
  fetchStatus?: string | null
  fetchCursor?: unknown
  pausedUntil?: bigint | number | null
  createdAt: bigint | number
  updatedAt: bigint | number
}

export type PreviewRow = {
  rowIndex: number
  kind: string
  title: string
  valid: boolean
  errors: string[]
  /** Non-blocking report entries, e.g. unmapped assignees. */
  warnings?: string[]
}

export type SerializedImportJob = {
  object: 'projects.import-job'
  id: string
  tenantId: string
  source: string
  projectId: string | null
  status: string
  rowCount: number
  successCount: number
  failureCount: number
  contentHash: string
  unmappedFields: string[]
  preview: PreviewRow[]
  notes: string[]
  /** Provider fetch state: fetching, paused, complete or failed; null for file uploads. */
  fetchStatus: string | null
  /** Unix seconds when a rate-limited fetch may resume. */
  pausedUntil: number | null
  createdAt: number
  updatedAt: number
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string')
    : []
}

function asPreview(value: unknown): { rows: PreviewRow[]; notes: string[] } {
  if (typeof value !== 'object' || value === null)
    return { rows: [], notes: [] }
  const record = value as Record<string, unknown>
  const rows = Array.isArray(record.rows) ? (record.rows as PreviewRow[]) : []
  const notes = asStringArray(record.notes)
  return { rows, notes }
}

export function serializeImportJob(row: ImportJobRow): SerializedImportJob {
  const preview = asPreview(row.preview)
  return {
    object: 'projects.import-job',
    id: row.id,
    tenantId: row.tenantId,
    source: row.source,
    projectId: row.projectId,
    status: row.status,
    rowCount: row.rowCount,
    successCount: row.successCount,
    failureCount: row.failureCount,
    contentHash: row.contentHash,
    unmappedFields: asStringArray(row.unmappedFields),
    preview: preview.rows,
    notes: preview.notes,
    fetchStatus: row.fetchStatus ?? null,
    pausedUntil:
      row.pausedUntil === null || row.pausedUntil === undefined
        ? null
        : fromDbUnixSeconds(row.pausedUntil),
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}

export type ImportJobRowRow = {
  id: string
  tenantId: string
  jobId: string
  rowIndex: number
  kind: string
  status: string
  externalRef: string | null
  createdId: string | null
  error: unknown
  createdAt: bigint | number
  updatedAt: bigint | number
}

export type SerializedImportJobRow = {
  object: 'projects.import-job-row'
  id: string
  jobId: string
  rowIndex: number
  kind: string
  status: string
  externalRef: string | null
  createdId: string | null
  error: { code: string; message: string } | null
  createdAt: number
  updatedAt: number
}

export function serializeImportJobRow(
  row: ImportJobRowRow
): SerializedImportJobRow {
  const error =
    typeof row.error === 'object' && row.error !== null
      ? (row.error as { code: string; message: string })
      : null
  return {
    object: 'projects.import-job-row',
    id: row.id,
    jobId: row.jobId,
    rowIndex: row.rowIndex,
    kind: row.kind,
    status: row.status,
    externalRef: row.externalRef,
    createdId: row.createdId,
    error,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}
