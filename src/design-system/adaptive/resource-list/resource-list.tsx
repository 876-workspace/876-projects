'use client'

import * as React from 'react'
import { useSearchParams } from 'next/navigation'
import { resolveListView } from '@/components/ui/lib/list-view'
import type { PhoneRowDefinition } from '@/components/ui/phone-list'

import { cn } from '@/lib/utils'
import { DataTablePagination } from '@/design-system/data/data-table-pagination'
import { ListViewSwitcher } from '@/design-system/data/list-view-switcher'

import type { PageAction } from '../actions/types'
import { useSizeClass } from '../environment/use-size-class'
import { PageHeader } from '../page-header/page-header'
import { PhoneListBody } from './phone-list-body'
import {
  ListControlsModeContext,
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
 *     <ResourceList.Controls><ResourceViewSubbar /></ResourceList.Controls>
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
  const [secondary, setSecondary] =
    React.useState<readonly PageAction[]>(NO_ACTIONS)
  const [displayOpen, setDisplayOpen] = React.useState(false)
  const [footer, setFooter] = React.useState<ResourceListFooterInfo | null>(
    null
  )
  const value = React.useMemo<ResourceListContextValue>(
    () => ({
      resource,
      copy,
      secondary,
      setSecondary,
      displayOpen,
      setDisplayOpen,
      footer,
      setFooter,
    }),
    [resource, copy, secondary, displayOpen, footer]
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
 * The page header: the title and the actions (D05). On compact the
 * secondary actions leave the top-bar menu for the Display sheet.
 */
function Header({
  title,
  actions = NO_ACTIONS,
  layoutSwitcher = false,
  children,
}: {
  title: React.ReactNode
  actions?: readonly PageAction[]
  /** The table, list and cards switch beside the actions on medium and expanded. */
  layoutSwitcher?: boolean
  /** `ResourceList.Controls`, on the header's second row. */
  children?: React.ReactNode
}) {
  const compact = useSizeClass() === 'compact'
  const { setSecondary } = useResourceList()
  const layout = resolveListView(useSearchParams().get('layout') ?? undefined)
  const secondary = React.useMemo(
    () => actions.filter((action) => action.placement === 'secondary'),
    [actions]
  )
  const shown = React.useMemo(
    () =>
      compact
        ? actions.filter((action) => action.placement !== 'secondary')
        : actions,
    [actions, compact]
  )
  React.useEffect(() => {
    setSecondary(compact ? secondary : NO_ACTIONS)
  }, [compact, secondary, setSecondary])
  return (
    <PageHeader.Root>
      <PageHeader.Title>{title}</PageHeader.Title>
      <PageHeader.Actions
        actions={shown}
        extra={
          layoutSwitcher ? (
            <ListViewSwitcher value={layout} paramKey="layout" />
          ) : undefined
        }
      />
      {children}
    </PageHeader.Root>
  )
}

/**
 * The list's controls, on the header's second row: the saved-views bar and
 * filter chips on medium and expanded; on compact the bar draws the Filter
 * and Display pills instead.
 */
function Controls({ children }: { children: React.ReactNode }) {
  const compact = useSizeClass() === 'compact'
  return (
    <ListControlsModeContext.Provider value={compact ? 'pills' : 'chips'}>
      <PageHeader.Controls data-list-controls={compact ? 'pills' : 'chips'}>
        {children}
      </PageHeader.Controls>
    </ListControlsModeContext.Provider>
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
  filtered,
  onClearFilters,
}: {
  desktop: React.ReactNode
  phoneRow: PhoneRowDefinition<Row>
  load: ResourceListLoad<Row>
  resetKey: string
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
export const ResourceList = { Root, Header, Controls, Body, Footer }
export {
  Root as ResourceListRoot,
  Header as ResourceListHeader,
  Controls as ResourceListControls,
  Body as ResourceListBody,
  Footer as ResourceListFooter,
}
