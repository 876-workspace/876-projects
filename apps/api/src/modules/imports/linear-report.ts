import { getError, type ProjectsError } from '../../http/errors.js'
import * as tenants from '../tenants/index.js'
import * as repository from './imports.repository.js'
import {
  REPORT_ENTITIES,
  type EntityReport,
  type ReconciliationReport,
  type ReportEntity,
  type ReportItem,
  type ReportOutcome,
} from './linear-import.types.js'

const COUNTER: Record<ReportOutcome, keyof EntityReport> = {
  created: 'created',
  updated: 'updated',
  skipped: 'skipped',
  failed: 'failed',
  unsupported: 'unsupported',
  conflict: 'conflicts',
}

function count(items: ReportItem[]): EntityReport {
  const report: EntityReport = {
    source: items.length,
    created: 0,
    updated: 0,
    skipped: 0,
    failed: 0,
    unsupported: 0,
    conflicts: 0,
    items,
  }
  for (const item of items) {
    const key = COUNTER[item.outcome] as Exclude<keyof EntityReport, 'items'>
    report[key] += 1
  }
  return report
}

/** Collects one outcome per source record; the last outcome for an id wins. */
export class ReportBuilder {
  private readonly items = new Map<ReportEntity, Map<string, ReportItem>>(
    REPORT_ENTITIES.map((entity) => [entity, new Map()])
  )

  constructor(previous?: ReconciliationReport | null) {
    if (previous)
      for (const entity of REPORT_ENTITIES)
        for (const item of previous.entities?.[entity]?.items ?? [])
          this.items.get(entity)!.set(item.sourceId, item)
  }

  record(
    entity: ReportEntity,
    sourceId: string,
    outcome: ReportOutcome,
    reason?: string
  ): void {
    this.items
      .get(entity)!
      .set(sourceId, { sourceId, outcome, ...(reason ? { reason } : {}) })
  }

  build(generatedAt: number): ReconciliationReport {
    const entities = {} as Record<ReportEntity, EntityReport>
    for (const entity of REPORT_ENTITIES)
      entities[entity] = count([...this.items.get(entity)!.values()])
    return { generatedAt, entities }
  }
}

export function parseReport(value: unknown): ReconciliationReport | null {
  if (typeof value !== 'object' || value === null) return null
  const record = value as Partial<ReconciliationReport>
  if (typeof record.entities !== 'object' || record.entities === null)
    return null
  const entities = {} as Record<ReportEntity, EntityReport>
  for (const entity of REPORT_ENTITIES) {
    const items = record.entities[entity]?.items
    entities[entity] = count(Array.isArray(items) ? items : [])
  }
  return {
    generatedAt: typeof record.generatedAt === 'number' ? record.generatedAt : 0,
    entities,
  }
}

function csvCell(value: string | number): string {
  const text = String(value)
  // A leading formula character is neutralised for spreadsheet users.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

/** One row per source record, plus a totals row per entity type. */
export function reportToCsv(report: ReconciliationReport): string {
  const lines = ['entity,row,source_id,outcome,reason']
  for (const entity of REPORT_ENTITIES) {
    const entry = report.entities[entity]
    lines.push(
      [
        entity,
        'total',
        '',
        `source=${entry.source} created=${entry.created} updated=${entry.updated} skipped=${entry.skipped} failed=${entry.failed} unsupported=${entry.unsupported} conflicts=${entry.conflicts}`,
        '',
      ]
        .map(csvCell)
        .join(',')
    )
    for (const item of entry.items)
      lines.push(
        [entity, 'item', item.sourceId, item.outcome, item.reason ?? '']
          .map(csvCell)
          .join(',')
      )
  }
  return `${lines.join('\n')}\n`
}

/** The stored report of a Linear job; it exists once a commit has run. */
export async function retrieveLinearReport(
  organizationId: string,
  jobId: string
): Promise<
  | { data: ReconciliationReport; error: null }
  | { data: null; error: ProjectsError }
> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) return { data: null, error: getError('projects/tenant-not-found') }
  const job = await repository.retrieveJob(tenant.id, jobId)
  if (!job || job.source !== 'linear-api')
    return { data: null, error: getError('projects/import-job-not-found') }
  const report = parseReport((job.preview as { report?: unknown } | null)?.report)
  if (!report) return { data: null, error: getError('projects/import-job-not-ready') }
  return { data: report, error: null }
}
