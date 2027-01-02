'use client'

import { useMemo, type ReactNode } from 'react'
import { useRouter, useSearchParams, usePathname } from 'next/navigation'
import type { LegacyColumnDef } from '@tanstack/react-table/legacy'

import { QuerySearchBar } from '@/components/patterns/query-search-bar'
import type { PhoneRowDefinition } from '@/components/ui/phone-list'
import type { PageAction } from '@/design-system/adaptive/actions/types'
import { heldRows } from '@/design-system/adaptive/resource-list/held-rows'
import {
  chooseListState,
  isOnline,
} from '@/design-system/adaptive/resource-list/list-state'
import { ListStateView } from '@/design-system/adaptive/resource-list/list-state-view'
import { ResourceList } from '@/design-system/adaptive/resource-list/resource-list'
import type {
  ListLoadError,
  ResourceListCopy,
} from '@/design-system/adaptive/resource-list/types'
import { Card } from '@/design-system/data/card'
import { DataTable } from '@/design-system/data/data-table'

export type CompleteListProps<Row extends { id: string }> = {
  /** Names the list, such as `projects.templates`. */
  resource: string
  copy: ResourceListCopy
  /** Every row there is: the browser searches and sorts them. */
  rows: readonly Row[]
  /** From `completeColumns`, made once outside the component. */
  columns: LegacyColumnDef<Row, unknown>[]
  phoneRow: Omit<PhoneRowDefinition<Row>, 'key'>
  /** The record's page; none for a row without one. */
  href?: (row: Row) => string | undefined
  /** Without it the list has no search field. */
  search?: { placeholder: string; text: (row: Row) => string }
  /** Why the rows could not be read. */
  error?: ListLoadError | null
  /** The page's header. Without it the list is a part of a page or record. */
  header?: { title: ReactNode; actions?: readonly PageAction[] }
  /** Between the header and the rows. */
  children?: ReactNode
  /** `page` when this list is its page's own, not a part of a record. */
  surface?: 'page'
}

const NO_ACTIONS: readonly PageAction[] = []

/**
 * A settings list that is always complete: search, a sortable table with its
 * count under it, and phone rows. It has no saved views.
 */
export function CompleteList<Row extends { id: string }>({
  resource,
  copy,
  rows,
  columns,
  phoneRow,
  href,
  search,
  error = null,
  header,
  children,
  surface,
}: CompleteListProps<Row>) {
  const router = useRouter()
  const pathname = usePathname()
  const query = useSearchParams().get('q')?.trim().toLowerCase() ?? ''
  const shown = useMemo(
    () =>
      search && query
        ? rows.filter((row) => search.text(row).toLowerCase().includes(query))
        : [...rows],
    [rows, search, query]
  )
  const definition = useMemo<PhoneRowDefinition<Row>>(
    () => ({
      ...phoneRow,
      key: (row) => row.id,
      href,
      chevron: Boolean(href),
    }),
    [phoneRow, href]
  )
  const state = chooseListState({
    error,
    count: shown.length,
    filtered: Boolean(search && query),
    online: isOnline(),
  })
  const clearSearch = () => router.replace(pathname)
  const stateView = state ? (
    <ListStateView
      kind={state}
      error={error}
      onRetry={() => router.refresh()}
      onClearFilters={clearSearch}
    />
  ) : null
  const summary = `${shown.length} ${shown.length === 1 ? copy.noun.replace(/s$/, '') : copy.noun}`

  return (
    <ResourceList.Root resource={resource} copy={copy}>
      {header ? (
        <ResourceList.Header
          title={header.title}
          actions={header.actions ?? NO_ACTIONS}
        >
          {search ? (
            <ResourceList.Controls>
              <ResourceList.Search
                basePath={pathname}
                placeholder={search.placeholder}
              />
            </ResourceList.Controls>
          ) : null}
        </ResourceList.Header>
      ) : search ? (
        <div className="max-w-sm">
          <QuerySearchBar
            basePath={pathname}
            placeholder={search.placeholder}
            clearOnEscape
          />
        </div>
      ) : null}
      {children}
      {stateView ?? (
        <ResourceList.Body
          desktop={
            <Card
              className="px-card"
              data-list-surface={surface === 'page' ? '' : undefined}
            >
              <DataTable
                columns={columns}
                data={shown}
                caption={copy.section}
                getRowId={(row) => row.id}
                getRowHref={href}
                phoneRow={definition}
                showFooter
                footerSummary={summary}
              />
            </Card>
          }
          phoneRow={definition}
          load={heldRows(shown)}
          resetKey={`${query}|${shown.map((row) => row.id).join(',')}`}
        />
      )}
      <ResourceList.Footer />
    </ResourceList.Root>
  )
}
