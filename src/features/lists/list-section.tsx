'use client'

import type { ReactNode } from 'react'

import type { PageAction } from '@/design-system/adaptive/actions/types'
import { ResourceList } from '@/design-system/adaptive/resource-list/resource-list'
import type { StateAction } from '@/design-system/adaptive/states/list-states'
import { FailureNotice } from '@/design-system/data/failure-notice'
import {
  ResourceManageViews,
  ResourceViewHeading,
  ResourceViewSubbar,
  useResourceViewContext,
} from '@/design-system/views'
import { ViewDisplayMenu } from '@/design-system/views/view-display-menu'
import type { ServedRows } from '@/lib/views/view-list-request'

import { useListContext } from './list-context'
import { ListRowsData } from './list-rows'
import type { ListDefinition, ListPage } from './list-types'

const NO_ACTIONS: PageAction[] = []

/**
 * A planning list's page: the view's heading, search and filters, the rows as
 * the view draws them, and the pager. It needs a `ListViewScope` around it.
 */
export function ListSection<Row extends { id: string }>({
  definition,
  served,
  actions = NO_ACTIONS,
  emptyAction,
  label,
  children,
  inRecord = false,
}: {
  /** The list is a part of a record's page, so its table keeps its card. */
  inRecord?: boolean
  definition: ListDefinition<Row>
  served: ServedRows<ListPage<Row>>
  actions?: PageAction[]
  /** What to do when there is nothing yet. */
  emptyAction?: StateAction
  /** The list's name, when it is not its resource's. */
  label?: string
  /** Between the header and the rows. */
  children?: ReactNode
}) {
  const view = useResourceViewContext()
  const { peopleError, savedViewsAvailable } = useListContext()
  const { resource } = view
  const copy = {
    ...definition.copy,
    empty: { ...definition.copy.empty, action: emptyAction },
  }
  return (
    <ResourceList.Root resource={resource.resource} copy={copy}>
      <ResourceList.Header
        title={
          <ResourceViewHeading
            label={label ?? resource.label}
            manageHref={`${view.basePath}/views`}
            savedViewsAvailable={savedViewsAvailable}
          />
        }
        actions={actions}
        layoutSwitcher={resource.layouts.length > 1}
        extra={
          // A table has its own settings; the other layouts have none.
          view.layout === 'table' || view.viewEditor ? undefined : (
            <span className="max-md:hidden">
              <ViewDisplayMenu view={view} />
            </span>
          )
        }
      >
        <ResourceList.Controls>
          <ResourceList.Search
            basePath={view.basePath}
            placeholder={definition.searchPlaceholder}
          />
          <ResourceViewSubbar />
        </ResourceList.Controls>
      </ResourceList.Header>
      {peopleError ? (
        <FailureNotice
          label="Names of people could not be loaded"
          error={peopleError}
        />
      ) : null}
      {children}
      <ListRowsData
        definition={definition}
        served={served}
        surface={inRecord ? undefined : 'page'}
      />
      <ResourceList.Footer />
    </ResourceList.Root>
  )
}

/** A list's Manage views page: favourites, default, pins and sharing. */
export function ManageListViews() {
  const { savedViewsAvailable } = useListContext()
  return <ResourceManageViews savedViewsAvailable={savedViewsAvailable} />
}
