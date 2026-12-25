import type { ComponentType } from 'react'
import type { ListRows } from '@876/projects/contracts'
import type { ListScope } from '@876/projects/list-views'
import type { ViewLayout } from '@876/projects/views'

import type { PhoneRowDefinition } from '@/components/ui/phone-list'
import type { ResourceListCopy } from '@/design-system/adaptive/resource-list/types'
import type { ViewTableColumn } from '@/design-system/data/table-view'
import type { PersonLabels } from '@/lib/people/display'
import type { ResourceViewsBootstrap } from '@/lib/views/load-resource-views'

export type ListPage<Row> = { data: Row[]; has_more: boolean }

/** What the server hands a list's page, beside its rows. */
export type ListSetup = {
  resource: keyof ListRows
  scope: ListScope
  views: ResourceViewsBootstrap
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

/**
 * How one planning list draws its rows. The view says which rows and columns
 * show; this says how each one reads.
 */
export type ListDefinition<Row extends { id: string }> = {
  copy: ResourceListCopy
  searchPlaceholder: string
  columns: (
    context: ListRowContext
  ) => Readonly<Record<string, ViewTableColumn<Row>>>
  phoneRow: (context: ListRowContext) => Omit<PhoneRowDefinition<Row>, 'key'>
  /** The record's page, for a row that has one. */
  href?: (row: Row) => string
  groupValue?: (row: Row, field: string) => string | null
  /** The name of the group a row is in, for a field without fixed options. */
  groupLabel?: (
    row: Row,
    field: string,
    context: ListRowContext
  ) => string | undefined
  rowActions?: (row: Row) => ListRowAction[]
  /** Layouts other than the table. */
  layouts?: Partial<
    Record<ViewLayout, ComponentType<{ rows: Row[] } & ListRowContext>>
  >
}
