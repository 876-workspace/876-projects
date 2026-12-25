import type { ComponentType, ReactNode } from 'react'
import type { ListRows, TimeTotals } from '@876/projects/contracts'
import type { ListScope } from '@876/projects/list-views'
import type { ModuleViewsSource, ViewLayout } from '@876/projects/views'

import type { PhoneRowDefinition } from '@/components/ui/phone-list'
import type { ResourceListCopy } from '@/design-system/adaptive/resource-list/types'
import type { DataTableBulkAction } from '@/design-system/data/data-table-action-bar'
import type { ViewTableColumn } from '@/design-system/data/table-view'
import type { PersonLabels } from '@/lib/people/display'
import type { ResourceViewsBootstrap } from '@/lib/views/load-resource-views'

export type ListPage<Row> = {
  data: Row[]
  has_more: boolean
  /** What every row the view matches adds up to, for a list of time. */
  totals?: TimeTotals
}

/** What the server hands a list's page, beside its rows. */
export type ListSetup = {
  resource: keyof ListRows
  scope: ListScope
  views: ResourceViewsBootstrap
  /** The custom module whose records these are, and what it is made of. */
  module?: ModuleViewsSource
  /** Whether the person may edit projects. */
  canEdit: boolean
  /** Names by user ID. */
  people: PersonLabels
  /** Pictures by user ID, where a person has one. */
  avatars: Readonly<Record<string, string | null>>
  peopleError: { code?: string; message: string } | null
}

/** One row's command, in the table's menu and on a phone. */
export type ListRowAction = {
  label: string
  href?: string
  onSelect?: () => void
  disabled?: boolean
  destructive?: boolean
}

/** What a column, phone row or layout needs beside the row itself. */
export type ListRowContext = Pick<ListSetup, 'people' | 'avatars'>

export type ListFooter = {
  summary: string
  totals: Readonly<Record<string, ReactNode>>
}

/**
 * How one list draws its rows. The view says which rows and columns
 * show; this says how each one reads.
 */
export type ListDefinition<Row extends { id: string }> = {
  copy: ResourceListCopy
  searchPlaceholder: string
  columns: (
    context: ListRowContext
  ) => Readonly<Record<string, ViewTableColumn<Row>>>
  phoneRow: (context: ListRowContext) => Omit<PhoneRowDefinition<Row>, 'key'>
  /**
   * The collection the rows' pages live under, such as `/goals`. Set it for a
   * list whose records step to the one before and after.
   */
  recordPath?: string
  /** The record's page; none for a row, or a list, without one. */
  href?: (row: Row) => string | undefined
  groupValue?: (row: Row, field: string) => string | null
  /** The name of the group a row is in, for a field without fixed options. */
  groupLabel?: (
    row: Row,
    field: string,
    context: ListRowContext
  ) => string | undefined
  rowActions?: (row: Row) => ListRowAction[]
  /** What a table offers for the rows a person selects. */
  bulkActions?: readonly DataTableBulkAction<Row>[]
  /** Rows that still change. They are read again where they stand. */
  isLive?: (row: Row) => boolean
  /**
   * What the rows on the page add up to, in total and by column ID, or every
   * row of the view where the server says so.
   */
  footer?: (rows: readonly Row[], totals: TimeTotals | undefined) => ListFooter
  /** Layouts other than the table. */
  layouts?: Partial<
    Record<ViewLayout, ComponentType<{ rows: Row[] } & ListRowContext>>
  >
}
