'use client'

import * as React from 'react'
import {
  ISSUE_DISPLAY_PROPERTIES,
  type Issue,
  type IssueDisplayProperty,
  type IssueDisplayState,
} from '@876/projects/contracts'

import { SectionHeading } from '@/components/patterns/section'
import { Card, CardContent } from '@/design-system/data/card'
import { useListViewPreferenceContext } from '@/design-system/data/list-view-switcher'
import type { IssueGroupBy } from '@/types/issues'

import type { IssueActionsConfig } from './issue-actions-menu'
import { IssuesGrid } from './issues-grid'
import type { IssuesGridSortKey } from './issues-grid-model'
import { IssuesTable } from './issues-table'

export const PROJECT_ISSUES_DEFAULT_PROPERTIES: readonly IssueDisplayProperty[] =
  [
    'identifier',
    'status',
    'priority',
    'assignee',
    'dueDate',
    'estimate',
    'updated',
  ]

export type IssuesGridControlsContextValue = {
  properties: readonly IssueDisplayProperty[]
  toggleProperty: (property: IssueDisplayProperty) => void
  showAllProperties: () => void
  groupBy: IssueGroupBy
  setGroupBy: (groupBy: IssueGroupBy) => void
  sortKey: IssuesGridSortKey
  setSortKey: (sortKey: IssuesGridSortKey) => void
}

const IssuesGridControlsContext =
  React.createContext<IssuesGridControlsContextValue | null>(null)

/**
 * Client-side Hide fields / Group / Sort state shared between a single
 * `ResourceToolbar` and `<IssuesData>` for Issues routes that do not expose
 * URL query parameters for display options (e.g. `/projects/[projectId]/issues`).
 */
export function IssuesGridControlsProvider({
  defaultProperties = PROJECT_ISSUES_DEFAULT_PROPERTIES,
  children,
}: {
  defaultProperties?: readonly IssueDisplayProperty[]
  children: React.ReactNode
}) {
  const [properties, setProperties] = React.useState<IssueDisplayProperty[]>(
    () => [...defaultProperties]
  )
  const [groupBy, setGroupBy] = React.useState<IssueGroupBy>('none')
  const [sortKey, setSortKey] =
    React.useState<IssuesGridSortKey>('updated-desc')

  const toggleProperty = React.useCallback((property: IssueDisplayProperty) => {
    setProperties((previous) => {
      const next = new Set(previous)
      if (next.has(property)) next.delete(property)
      else next.add(property)
      if (next.size === 0) return previous
      return ISSUE_DISPLAY_PROPERTIES.filter((entry) => next.has(entry))
    })
  }, [])

  const showAllProperties = React.useCallback(() => {
    setProperties([...ISSUE_DISPLAY_PROPERTIES])
  }, [])

  const value = React.useMemo<IssuesGridControlsContextValue>(
    () => ({
      properties,
      toggleProperty,
      showAllProperties,
      groupBy,
      setGroupBy,
      sortKey,
      setSortKey,
    }),
    [properties, toggleProperty, showAllProperties, groupBy, sortKey]
  )

  return (
    <IssuesGridControlsContext.Provider value={value}>
      {children}
    </IssuesGridControlsContext.Provider>
  )
}

export function useIssuesGridControls() {
  return React.useContext(IssuesGridControlsContext)
}

/**
 * Wraps the streamed Issues card and mounts the left `SavedViewsRail` beside it
 * when the stored list view is `'grid'`.
 */
export function IssuesViewLayout({
  savedViewsRail,
  children,
}: {
  savedViewsRail?: React.ReactNode
  children: React.ReactNode
}) {
  const viewContext = useListViewPreferenceContext()
  const isGrid = viewContext?.view === 'grid'

  if (!isGrid) {
    return (
      <Card className="py-2">
        <CardContent className="px-0">{children}</CardContent>
      </Card>
    )
  }

  return (
    <div className="flex items-start gap-4">
      {savedViewsRail}
      <Card className="min-w-0 flex-1 overflow-hidden py-0">
        <CardContent className="px-0">{children}</CardContent>
      </Card>
    </div>
  )
}

export type IssuesCollectionGroup = {
  key: string
  label: string
  issues: Issue[]
}

/**
 * Switches between Console's dense `IssuesGrid` and the existing `IssuesTable`
 * inside `<IssuesData>` based on `ListViewPreferenceProvider`.
 */
export function IssuesCollectionView({
  rows,
  collection,
  groups,
  groupBy,
  display,
  ungroupedProperties,
  groupedProperties,
  userLabels,
  projectLabels,
  actions,
  constantNote,
  emptyTitle,
  emptyDescription,
  pagination,
}: {
  rows: readonly Issue[]
  collection?: string
  groups: readonly IssuesCollectionGroup[]
  groupBy: IssueGroupBy
  display: IssueDisplayState
  ungroupedProperties: readonly IssueDisplayProperty[]
  groupedProperties: readonly IssueDisplayProperty[]
  userLabels: Readonly<Record<string, string>>
  projectLabels: Readonly<Record<string, string>>
  actions: IssueActionsConfig
  constantNote?: string
  emptyTitle: string
  emptyDescription: string
  pagination: React.ReactNode
}) {
  const viewContext = useListViewPreferenceContext()
  const gridControls = useIssuesGridControls()
  const isGrid = viewContext?.view === 'grid'

  if (isGrid) {
    const activeProperties = gridControls
      ? gridControls.properties
      : display.properties
    const activeGroupBy = gridControls ? gridControls.groupBy : groupBy
    return (
      <>
        <IssuesGrid
          issues={rows}
          issuesHref="/issues"
          properties={activeProperties}
          userLabels={userLabels}
          groupBy={activeGroupBy}
          showEmptyGroups={display.showEmptyGroups}
          defaultOrder={display.order}
          sortKey={gridControls?.sortKey}
          onSortKeyChange={gridControls?.setSortKey}
          selectable={rows.length > 0}
          actions={actions}
          emptyTitle={emptyTitle}
          emptyDescription={emptyDescription}
        />
        <div className="border-divider border-t px-4 py-3">{pagination}</div>
      </>
    )
  }

  return (
    <>
      {groupBy === 'none' || groups.length === 0 ? (
        <IssuesTable
          issues={groupBy === 'none' ? rows : []}
          issuesHref="/issues"
          collection={collection}
          properties={ungroupedProperties}
          userLabels={userLabels}
          projectLabels={projectLabels}
          simplifiedColumns
          actions={actions}
          constantNote={constantNote}
          emptyTitle={emptyTitle}
          emptyDescription={emptyDescription}
        />
      ) : (
        <div className="flex flex-col gap-5">
          {groups.map((group) => (
            <section key={group.key} aria-label={group.label}>
              <SectionHeading
                title={group.label}
                detail={`${group.issues.length} ${group.issues.length === 1 ? 'issue' : 'issues'}`}
              />
              <IssuesTable
                issues={group.issues}
                issuesHref="/issues"
                properties={groupedProperties}
                userLabels={userLabels}
                projectLabels={projectLabels}
                simplifiedColumns
                actions={actions}
              />
            </section>
          ))}
        </div>
      )}
      <div className="pt-3">{pagination}</div>
    </>
  )
}
