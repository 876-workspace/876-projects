'use client'

import * as React from 'react'
import type { PhoneRowDefinition } from '@/components/ui/phone-list'

import { cn } from '@/lib/utils'
import { QuerySearchBar } from '@/components/patterns/query-search-bar'
import { DataTablePagination } from '@/design-system/data/data-table-pagination'
import { ViewLayoutSwitcher } from '@/design-system/views/view-layout-switcher'

import type { PageAction } from '../actions/types'
import { useSizeClass } from '../environment/use-size-class'
import { PageHeader } from '../page-header/page-header'
import { PhoneListBody } from './phone-list-body'
import {
  ResourceListContext,
  useResourceList,
  type ResourceListContextValue,
} from './resource-list-context'
import type {
  ResourceListCopy,
  ResourceListFooterInfo,
  ResourceListLoad,
} from './types'

const NO_ACTIONS: readonly PageAction[] = []

/**
 * A resource list page (D12). It mounts exactly one body: the desktop table,
 * cards or condensed list with the 20/50/100 pager on medium and expanded,
 * and Invoice's phone rows with scroll loading on compact.
 *
 * ```tsx
 * <ResourceList.Root resource="console.users" copy={copy}>
 *   <ResourceList.Header title={<ResourceViewHeading … />} actions={actions}>
 *     <ResourceList.Controls>
 *       <ResourceList.Search basePath="/users" placeholder="Search users…" />
 *       <ResourceViewSubbar />
 *     </ResourceList.Controls>
 *   </ResourceList.Header>
 *   <ResourceList.Body desktop={<UsersDesktopBody />} phoneRow={userPhoneRow} … />
 *   <ResourceList.Footer />
 * </ResourceList.Root>
 * ```
 */
function Root({
  resource,
  copy,
  className,
  children,
}: {
  resource: string
  copy: ResourceListCopy
  className?: string
  children: React.ReactNode
}) {
  const [footer, setFooter] = React.useState<ResourceListFooterInfo | null>(
    null
  )
  const value = React.useMemo<ResourceListContextValue>(
    () => ({
      copy,
      footer,
      setFooter,
    }),
    [copy, footer]
  )
  return (
    <ResourceListContext.Provider value={value}>
      <div
        data-console-ds=""
        data-slot="resource-list"
        data-resource={resource}
        className={cn('ds-resource-list', className)}
      >
        {children}
      </div>
    </ResourceListContext.Provider>
  )
}

/**
 * The page header: the title and the actions (D05).
 */
function Header({
  title,
  actions = NO_ACTIONS,
  layoutSwitcher = false,
  extra,
  children,
}: {
  title: React.ReactNode
  actions?: readonly PageAction[]
  /** The layouts of the page's view, beside the actions on medium and expanded. */
  layoutSwitcher?: boolean
  /** The list's own controls, before the layouts. */
  extra?: React.ReactNode
  /** `ResourceList.Controls`, on the header's second row. */
  children?: React.ReactNode
}) {
  return (
    <PageHeader.Root>
      <PageHeader.Title>{title}</PageHeader.Title>
      <PageHeader.Actions
        actions={actions}
        extra={
          layoutSwitcher || extra ? (
            <>
              {extra}
              {layoutSwitcher ? <ViewLayoutSwitcher /> : null}
            </>
          ) : undefined
        }
      />
      {children}
    </PageHeader.Root>
  )
}

/**
 * The list's controls: search on every size, with filter chips on wider lists.
 */
function Controls({ children }: { children: React.ReactNode }) {
  const compact = useSizeClass() === 'compact'
  return (
    <PageHeader.Controls data-list-controls={compact ? 'search' : 'chips'}>
      {children}
    </PageHeader.Controls>
  )
}

/** True when a key press started in something the user types into. */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return (
    target.isContentEditable ||
    target.closest(
      'input, textarea, select, [contenteditable]:not([contenteditable="false"])'
    ) !== null
  )
}

/**
 * The list's search field: the first child of `ResourceList.Controls`, so it
 * leads the header's second row on every list page (D01). It writes `?q=`
 * on `basePath`. `/` focuses it from anywhere that is not a text field, and
 * Escape in the field clears it and leaves it.
 */
function Search({
  placeholder,
  basePath,
}: {
  placeholder: string
  basePath: string
}) {
  const ref = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== '/' || event.defaultPrevented) return
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (isTypingTarget(event.target)) return
      const input = ref.current?.querySelector('input')
      if (!input || input.disabled) return
      event.preventDefault()
      input.focus()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])
  return (
    <div ref={ref} data-slot="list-search" className="ds-list-search">
      <React.Suspense>
        <QuerySearchBar
          basePath={basePath}
          placeholder={placeholder}
          clearOnEscape
        />
      </React.Suspense>
    </div>
  )
}

/**
 * The rows. Reads the size class and renders only `desktop` on medium and
 * expanded, only the phone body on compact: never both, so the server HTML
 * for a phone has no table.
 */
function Body<Row extends { id: string }>({
  desktop,
  phoneRow,
  load,
  resetKey,
  refreshKey,
  filtered,
  onClearFilters,
}: {
  desktop: React.ReactNode
  phoneRow: PhoneRowDefinition<Row>
  load: ResourceListLoad<Row>
  resetKey: string
  refreshKey?: string
  filtered?: boolean
  onClearFilters?: () => void
}) {
  const compact = useSizeClass() === 'compact'
  if (!compact) return <>{desktop}</>
  return (
    <PhoneListBody
      definition={phoneRow}
      load={load}
      resetKey={resetKey}
      refreshKey={refreshKey}
      filtered={filtered}
      onClearFilters={onClearFilters}
    />
  )
}

/**
 * The pager on medium and expanded; on compact, "All N loaded" once the
 * last page is in (the load-more sentinel sits in the rows).
 */
function Footer() {
  const { footer, copy } = useResourceList()
  const compact = useSizeClass() === 'compact'
  if (!footer) return null
  if (footer.mode === 'pager') {
    if (compact || footer.count === 0) return null
    return (
      <DataTablePagination
        firstId={footer.firstId}
        lastId={footer.lastId}
        hasMore={footer.hasMore}
        count={footer.count}
        limit={footer.limit}
      />
    )
  }
  if (!compact || footer.hasMore || footer.loaded === 0) return null
  return (
    <p
      data-slot="resource-list-footer"
      role="status"
      className="ds-list-footer"
    >
      All {footer.loaded} {copy.noun} loaded
    </p>
  )
}

/**
 * The parts as one namespace for client components. A server component
 * cannot dot into a client module, so it imports the named parts instead.
 */
export const ResourceList = { Root, Header, Controls, Search, Body, Footer }
export {
  Root as ResourceListRoot,
  Header as ResourceListHeader,
  Controls as ResourceListControls,
  Search as ResourceListSearch,
  Body as ResourceListBody,
  Footer as ResourceListFooter,
}
