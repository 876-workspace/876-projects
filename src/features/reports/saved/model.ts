import type { SavedView } from '@876/projects/contracts'
import {
  projectsReportRegistry,
  savedReportDisplaySchema,
  savedReportSpecSchema,
  type SavedReportSpec,
} from '@876/projects/reports'

import { viewerHref } from '../viewer/url-state'

export type SavedReportEntry = {
  id: string
  /** The report definition it runs. */
  key: string
  name: string
  description: string | null
  visibility: 'personal' | 'shared'
  owned: boolean
  view: 'table' | 'chart'
  /** `null` when the saved scope can no longer be used. */
  spec: SavedReportSpec | null
  invalidParts: string[]
  href: string
}

export type PinnedReport =
  { type: 'report'; key: string } | { type: 'saved'; report: SavedReportEntry }

export type ReportViews = {
  /** The viewer's saved reports and the shared ones they can run. */
  saved: SavedReportEntry[]
  /** The viewer's own pins, in saved-view order. */
  pinned: PinnedReport[]
}

/** The viewer URL that carries the saved query, so opening it runs it again. */
export function savedReportHref(
  entry: Pick<SavedReportEntry, 'id' | 'key' | 'spec' | 'view'>
): string {
  const chart = projectsReportRegistry.get(entry.key)?.capabilities.chart
  const hideChart = !!chart && entry.view === 'table'
  if (!entry.spec) return `/reports/${entry.key}?saved=${entry.id}`
  return viewerHref(entry.key, {
    query: entry.spec,
    compare: false,
    cursor: null,
    saved: entry.id,
    hideChart,
  })
}

const keyOf = (filters: unknown) => {
  const key = (filters as { key?: unknown } | null)?.key
  return typeof key === 'string' && projectsReportRegistry.get(key) ? key : null
}

/** Reads the report views the service listed for this viewer. */
export function readReportViews(
  rows: readonly SavedView[],
  userId: string
): ReportViews {
  const reports = rows.flatMap((row) => {
    const key = row.subjectType === 'report' ? keyOf(row.filters) : null
    if (!key) return []
    const display = savedReportDisplaySchema.safeParse(row.display)
    return [
      {
        row,
        key,
        display: display.success
          ? display.data
          : { view: 'table' as const, pinned: false, pinOf: undefined },
      },
    ]
  })

  const saved = reports.flatMap(({ row, key, display }) => {
    if (display.pinOf) return []
    const spec = savedReportSpecSchema.safeParse(row.filters)
    const entry = {
      id: row.id,
      key,
      name: row.name,
      description: row.description,
      visibility: row.visibility,
      owned: row.ownerUserId === userId,
      view: display.view,
      spec: spec.success ? spec.data : null,
      invalidParts: row.invalidParts ?? [],
    }
    return [{ ...entry, href: savedReportHref(entry) }]
  })

  const byId = new Map(saved.map((entry) => [entry.id, entry]))
  const seen = new Set<string>()
  const pinned = reports.flatMap<PinnedReport>(({ row, key, display }) => {
    if (row.ownerUserId !== userId || !display.pinned) return []
    if (display.pinOf?.type === 'report') {
      if (seen.has(`report:${key}`)) return []
      seen.add(`report:${key}`)
      return [{ type: 'report', key }]
    }
    // A pin of a report that was deleted or made personal shows nothing.
    const report = byId.get(
      display.pinOf?.type === 'saved' ? display.pinOf.id : row.id
    )
    if (!report || seen.has(report.id)) return []
    seen.add(report.id)
    return [{ type: 'saved', report }]
  })

  return { saved, pinned }
}

export const isReportPinned = (views: ReportViews, key: string) =>
  views.pinned.some((pin) => pin.type === 'report' && pin.key === key)

export const isSavedReportPinned = (views: ReportViews, id: string) =>
  views.pinned.some((pin) => pin.type === 'saved' && pin.report.id === id)
