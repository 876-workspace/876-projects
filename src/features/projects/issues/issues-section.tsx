'use client'

import type { ReactNode } from 'react'
import { isViewGroup, type ViewCondition } from '@876/projects/views'

import type { PageAction } from '@/design-system/adaptive/actions/types'
import { ResourceList } from '@/design-system/adaptive/resource-list/resource-list'
import type { ResourceListCopy } from '@/design-system/adaptive/resource-list/types'
import { FailureNotice } from '@/design-system/data/failure-notice'
import { Page } from '@/design-system/layout/page'
import { Button } from '@/design-system/primitives/button'
import {
  ResourceManageViews,
  ResourceViewHeading,
  ResourceViewSubbar,
  useResourceViewContext,
} from '@/design-system/views'
import { ViewDisplayMenu } from '@/design-system/views/view-display-menu'
import type { ServedRows } from '@/lib/views/view-list-request'

import { IssuesListData } from './issues-list-data'
import { useIssuesContext } from './issues-context'
import type { IssuePage } from './load-issue-rows'

const copy = (newIssueHref: string | undefined): ResourceListCopy => ({
  section: 'Issues',
  noun: 'issues',
  empty: {
    title: 'No issues yet',
    description:
      'Create an issue to track a problem, request, or investigation.',
    action: newIssueHref
      ? { label: 'New issue', href: newIssueHref }
      : undefined,
  },
  noResults: { title: 'No issues match' },
  error: { title: 'Issues could not be loaded' },
})

/**
 * A page of Issues: the view's heading, search and filters, the rows as the
 * view draws them, and the pager. It needs an `IssuesViewScope` around it.
 */
export function IssuesSection({
  label = 'Issues',
  manageHref,
  newIssueHref,
  actions,
  served,
}: {
  label?: string
  manageHref?: string
  newIssueHref?: string
  actions: PageAction[]
  served: ServedRows<IssuePage>
}) {
  const view = useResourceViewContext()
  const { reference, savedViewsAvailable } = useIssuesContext()
  return (
    <ResourceList.Root resource="projects.issues" copy={copy(newIssueHref)}>
      <ResourceList.Header
        title={
          <ResourceViewHeading
            label={label}
            manageHref={manageHref}
            savedViewsAvailable={savedViewsAvailable}
          />
        }
        actions={actions}
        layoutSwitcher
        extra={
          <>
            <SubIssuesToggle />
            {/* A table has its own settings; the other layouts have none. */}
            {view.layout === 'table' || view.viewEditor ? null : (
              <span className="max-md:hidden">
                <ViewDisplayMenu view={view} />
              </span>
            )}
          </>
        }
      >
        <ResourceList.Controls>
          <ResourceList.Search
            basePath={view.basePath}
            placeholder="Search issues by title or ID…"
          />
          <ResourceViewSubbar />
        </ResourceList.Controls>
      </ResourceList.Header>
      {reference.error ? (
        <FailureNotice
          label="Some issue data could not be loaded"
          error={reference.error}
        />
      ) : null}
      <IssuesListData served={served} surface="page" />
      <ResourceList.Footer />
    </ResourceList.Root>
  )
}

/** The Issues of another record, as a section of that record's page. */
export function IssuesOfRecord({
  empty,
  served,
}: {
  empty: ResourceListCopy['empty']
  served: ServedRows<IssuePage>
}) {
  const view = useResourceViewContext()
  return (
    <ResourceList.Root
      resource="projects.issues"
      copy={{ ...copy(undefined), empty }}
    >
      <ResourceList.Controls>
        <ResourceList.Search
          basePath={view.basePath}
          placeholder="Search these issues…"
        />
        <ResourceViewSubbar />
      </ResourceList.Controls>
      <IssuesListData served={served} />
      <ResourceList.Footer />
    </ResourceList.Root>
  )
}

/** The list's Manage views page: favourites, default, pins and sharing. */
export function ManageIssueViews() {
  const { savedViewsAvailable } = useIssuesContext()
  return <ResourceManageViews savedViewsAvailable={savedViewsAvailable} />
}

/** The page's frame, for a list that is a page of its own. */
export function IssuesPage({ children }: { children: ReactNode }) {
  return <Page className="min-h-full gap-3 md:gap-4">{children}</Page>
}

const TOP_LEVEL: ViewCondition = { field: 'parent', operator: 'is-empty' }

const isTopLevel = (node: unknown) =>
  (node as ViewCondition).field === TOP_LEVEL.field &&
  (node as ViewCondition).operator === TOP_LEVEL.operator

/** Leaves sub-issues out by a condition of the filter, so the server does it. */
function SubIssuesToggle() {
  const view = useResourceViewContext()
  const filter = view.activeFilter
  const hidden = Boolean(
    filter?.logic === 'and' &&
    filter.conditions.some((node) => !isViewGroup(node) && isTopLevel(node))
  )
  const toggle = () => {
    if (hidden) {
      const conditions = filter!.conditions.filter(
        (node) => isViewGroup(node) || !isTopLevel(node)
      )
      view.setFilter(
        conditions.length ? { logic: 'and', conditions } : undefined
      )
    } else
      view.setFilter(
        !filter
          ? { logic: 'and', conditions: [TOP_LEVEL] }
          : filter.logic === 'and'
            ? { ...filter, conditions: [...filter.conditions, TOP_LEVEL] }
            : { logic: 'and', conditions: [filter, TOP_LEVEL] }
      )
  }
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="max-md:hidden"
      aria-pressed={!hidden}
      onClick={toggle}
    >
      Sub-issues
    </Button>
  )
}
