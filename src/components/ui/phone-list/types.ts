import type { ReactNode } from 'react'
import type { IconComponent } from '../icons'

/** One action on a phone row: in its action sheet, and as a swipe button. */
export type PhoneRowAction = {
  label: string
  icon?: IconComponent
  onSelect?: () => void
  href?: string
  /** The first action with `swipe` is the row's swipe primary (D08). */
  swipe?: boolean
  tone?: 'default' | 'primary' | 'destructive'
}

/** How one resource's row reads on a phone list. Data only, no layout. */
export type PhoneRowDefinition<Row> = {
  key: (row: Row) => string
  /**
   * The record's page. Rows without a page of their own leave it out, and a
   * tap opens the row's action sheet instead.
   */
  href?: (row: Row) => string | undefined
  /** Accessible name of the row's link, such as "View invoice INV-000091". */
  label?: (row: Row) => string
  primary: (row: Row) => ReactNode
  amount?: (row: Row) => ReactNode
  /** Joined with ' · '. Empty pieces are dropped. */
  secondary: (row: Row) => ReactNode[]
  meta?: (row: Row) => ReactNode
  leading?: (row: Row) => ReactNode
  actions?: (row: Row) => PhoneRowAction[]
  /** Draw a chevron at the row's trailing edge (Console's record rows). */
  chevron?: boolean
}

/** The result shape every Invoice list loader already returns. */
export type PhoneListPageResult<T> =
  | { data: { data: T[]; has_more: boolean }; error: null }
  | { data: null; error: { message: string; code?: string } }
