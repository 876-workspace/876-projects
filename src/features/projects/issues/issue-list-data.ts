import 'server-only'

import { cache } from 'react'
import type { IssueListScope } from '@876/projects/list-views'
import type { AccessContext } from '@876/projects/shared/core/access/index'

import type { FilterQueryInput } from '@/components/patterns/filter-href'
import { createIssueAction } from '@/design-system/adaptive/actions/projects-common-actions'
import type { PageAction } from '@/design-system/adaptive/actions/types'
import {
  canAccess,
  canAccessModule,
  resolveAccessContext,
} from '@/lib/auth/access-context'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import {
  loadResourceViews,
  type ResourceViewsBootstrap,
} from '@/lib/views/load-resource-views'
import { serveViewRows } from '@/lib/views/serve-view-rows'
import { listViewActor } from '@/lib/views/view-api'
import type { ServedRows } from '@/lib/views/view-list-request'

import { issueListResource, type IssueListKind } from './issue-list-kinds'
import { loadIssueReference } from './load-issue-reference'
import { loadIssueRows, type IssuePage } from './load-issue-rows'
import type { RecordIssues } from './record-issues'

/** A section of another record has standard views only. */
const NO_SAVED_VIEWS: ResourceViewsBootstrap = { available: false }

const viewsOf = (kind: IssueListKind, scope: IssueListScope) =>
  kind === 'section'
    ? Promise.resolve(NO_SAVED_VIEWS)
    : loadResourceViews('projects.issues', scope.project)

/** What an `IssuesViewScope` needs: the views and the names beside the rows. */
export async function loadIssueList(
  kind: IssueListKind,
  scope: IssueListScope = {}
) {
  const { orgId, userId } = await requireProjectsContext()
  const [views, reference] = await Promise.all([
    viewsOf(kind, scope),
    loadIssueReference(orgId, userId),
  ])
  return { views, reference }
}

/** The first page of Issues, already being read when the page is sent. */
export async function serveIssueRows({
  kind,
  scope = {},
  searchParams,
}: {
  kind: IssueListKind
  scope?: IssueListScope
  searchParams: FilterQueryInput
}): Promise<ServedRows<IssuePage>> {
  const { orgId, userId } = await requireProjectsContext()
  return serveViewRows({
    resource: issueListResource(kind),
    views: () => viewsOf(kind, scope),
    searchParams,
    read: async (params) =>
      loadIssueRows(orgId, await listViewActor(orgId, userId), params, scope),
  })
}

/** A record's Issues for a section of its page; null without access to Issues. */
export async function loadRecordIssues(
  scope: IssueListScope,
  searchParams: FilterQueryInput
): Promise<RecordIssues | null> {
  const { orgId, userId } = await requireProjectsContext()
  const access = await resolveAccessContext(userId, orgId)
  if (
    access.status !== 'ok' ||
    !canAccessModule(access.context, 'issues') ||
    !canAccess(access.context, 'issues.view')
  )
    return null
  const [list, served] = await Promise.all([
    loadIssueList('section', scope),
    serveIssueRows({ kind: 'section', scope, searchParams }),
  ])
  return { scope, ...list, served }
}

/** Creating an Issue from a list, when the person may. */
export function newIssueActions(
  access: AccessContext,
  projectId?: string
): { newIssueHref?: string; actions: PageAction[] } {
  if (!canAccess(access, 'issues.create')) return { actions: [] }
  const newIssueHref = projectId
    ? `/issues/new?project=${encodeURIComponent(projectId)}`
    : '/issues/new'
  return {
    newIssueHref,
    actions: [createIssueAction('issues', { href: newIssueHref })],
  }
}

/** One read of the project for a layout and its page. */
export const loadProjectOfIssues = cache(async (projectId: string) => {
  const { orgId } = await requireProjectsContext()
  return projects.projects.retrieve(orgId, projectId)
})
