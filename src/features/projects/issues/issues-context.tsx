'use client'

import { createContext, use, useCallback, useMemo, type ReactNode } from 'react'
import type { Issue } from '@876/projects/contracts'
import type { IssueListScope } from '@876/projects/list-views'

import { useRecordCollectionParams } from '@/components/ui/lib/collection-state'
import {
  ResourceViewProvider,
  useResourceViewContext,
} from '@/design-system/views'
import { createListViewApi, type ListViewApi } from '@/lib/client/list-views'
import type { ResourceViewsBootstrap } from '@/lib/views/load-resource-views'
import { useProjectsResourceView } from '@/lib/views/use-projects-resource-view'

import { issueInListHref } from './issue-collection'
import { IssueHrefProvider } from './issue-href'
import { issueListPath } from './issue-links'
import { issueListResource, type IssueListKind } from './issue-list-kinds'
import type { IssueListReference } from './load-issue-reference'

type IssuesContextValue = {
  api: ListViewApi
  scope: IssueListScope
  reference: IssueListReference
  savedViewsAvailable: boolean
  /** What this list lets people do with a row beyond an Issue's own menu. */
  rowActions?: (issue: Issue) => { label: string; onSelect: () => void }[]
}

const IssuesContext = createContext<IssuesContextValue | null>(null)

export function useIssuesContext(): IssuesContextValue {
  const value = use(IssuesContext)
  if (!value) throw new Error('Issue lists need an IssuesViewScope.')
  return value
}

/**
 * One list of Issues on views: the workspace's, or those of one record when
 * `scope` names it. No view or filter can leave that record.
 */
export function IssuesViewScope({
  kind = 'issues',
  basePath,
  scope,
  views,
  reference,
  rowActions,
  children,
}: {
  kind?: IssueListKind
  basePath: string
  scope?: IssueListScope
  views: ResourceViewsBootstrap
  reference: IssueListReference
  rowActions?: IssuesContextValue['rowActions']
  children: ReactNode
}) {
  const scopeKey = JSON.stringify(scope ?? {})
  // Kept while the page is rendered again, so its counts and fields are not
  // asked for each time.
  const api = useMemo(
    () =>
      createListViewApi('projects.issues', JSON.parse(scopeKey), '/api/issues'),
    [scopeKey]
  )
  const value = useMemo<IssuesContextValue>(
    () => ({
      api,
      scope: JSON.parse(scopeKey),
      reference,
      savedViewsAvailable: views.available,
      rowActions,
    }),
    [api, scopeKey, reference, views.available, rowActions]
  )
  const view = useProjectsResourceView({
    resource: issueListResource(kind),
    basePath,
    bootstrap: views,
    api,
    projectId: scope?.project,
  })
  return (
    <IssuesContext value={value}>
      <ResourceViewProvider view={view}>
        <IssueLinks>{children}</IssueLinks>
      </ResourceViewProvider>
    </IssuesContext>
  )
}

function IssueLinks({ children }: { children: ReactNode }) {
  const { scope } = useIssuesContext()
  const view = useResourceViewContext()
  const params = useRecordCollectionParams(
    issueListPath(scope),
    view.activeViewRef
  )
  const hrefFor = useCallback(
    (identifier: string) => issueInListHref(identifier, { params, scope }),
    [params, scope]
  )
  return <IssueHrefProvider value={hrefFor}>{children}</IssueHrefProvider>
}
