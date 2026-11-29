import type { TimeEntry } from '@876/projects/shared/time/index'

/** Timesheet/entry lifecycle status. Mirrors the `@876/time` contract. */
export type { ApprovalStatus } from '@876/projects/shared/time/index'

/**
 * Host-supplied context option. The package never knows the Projects or
 * Billing schemas: the host maps its own records to `{ value, label }`
 * pairs and passes them in. `group` lets the host separate e.g. project
 * work-items from customer billing projects under one select.
 */
export type ContextOption = {
  value: string
  label: string
  group?: string
}

export type WorkerOption = {
  value: string
  label: string
}

/**
 * A time entry plus the host-resolved display labels. The host owns the
 * context schemas, so it resolves `contextLabel`/`workerLabel` before
 * rendering; this package only displays the strings.
 */
export type TimeEntryRow = TimeEntry & {
  contextLabel: string
  workerLabel: string
  locked?: boolean
}

/**
 * Per-surface gates for the row `···` menu. The host derives these from its
 * own permission checks; this package never checks permissions itself. A
 * locked row additionally hides Edit and Delete regardless of these flags.
 */
export type TimeEntryRowActions = {
  edit?: boolean
  clone?: boolean
  history?: boolean
  remove?: boolean
}

/** Host-owned destination for one row action menu item. */
export type ExtraColumn = {
  key: string
  header: string
  cell: (row: TimeEntryRow) => React.ReactNode
}
