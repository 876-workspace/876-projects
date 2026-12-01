import type { Metadata } from 'next'
import { Suspense } from 'react'

import { IssueFilterBar } from '@/features/projects/components/issue-filter-bar'
import { IssuesData } from '@/features/projects/components/issues-data'
import { AgentSessionsData } from '@/features/delivery/components/agent-sessions-data'
import { parseIssueFilters } from '@/features/projects/issue-filters'
import { loadMemberLabels } from '@/features/projects/member-labels'
import {
  buildIssueStatusOptions,
  loadWorkflowStateOptions,
  resolveIssueStatus,
} from '@/features/projects/workflow-state-options'
import { canAccess, canAccessModule } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import {
  DataTableSkeleton,
  type DataTableSkeletonColumn,
} from '@/design-system/data/data-table-skeleton'
import { ViewHeading } from '@/design-system/data/view-heading'
import { Page } from '@/design-system/layout/page'
import type { IssueSearchParams } from '@/types/issues'

export const metadata: Metadata = { title: 'Issues' }

const ISSUE_SKELETON_COLUMNS: DataTableSkeletonColumn[] = [
  { label: 'Identifier' },
  { label: 'Title' },
  { label: 'Status', cell: 'badge' },
  { label: 'Priority' },
  { label: 'Assignee' },
  { label: 'Updated' },
]

type Props = { searchParams: Promise<IssueSearchParams> }

export default async function IssuesPage({ searchParams }: Props) {
  const access = await requireAppAccess({
    module: 'issues',
    permission: 'issues.view',
  })
  const { orgId, userId } = await requireProjectsContext()
  const params = await searchParams
  const filters = parseIssueFilters(params)
  const [stateOptions, projectList, labelList, memberResult] =
    await Promise.all([
      loadWorkflowStateOptions(orgId),
      projects.projects.list(orgId, { limit: 100 }),
      projects.labels.list(orgId),
      loadMemberLabels(orgId),
    ])
  const states = stateOptions.states
  const resolved = resolveIssueStatus(filters.values.status ?? 'all', states)
  const statusOptions = buildIssueStatusOptions(stateOptions.scopedStates)
  const query = {
    ...filters.query,
    status: resolved.queryStatus,
    ...(params.view === 'mine' ? { assignee: userId } : {}),
    ...(params.view === 'created' ? { creator: userId } : {}),
  }
  const pagingParams = new URLSearchParams()
  for (const [key, value] of Object.entries(params))
    if (value && key !== 'cursor') pagingParams.set(key, value)
  const paginationHref = `/issues${pagingParams.size ? `?${pagingParams}` : ''}`
  const values = {
    ...filters.values,
    status: resolved.headingValue,
    ...(params.view === 'mine' ? { assignee: userId } : {}),
  }
  const chromeError =
    stateOptions.error ??
    projectList.error ??
    labelList.error ??
    memberResult.error
  const memberOptions = Object.entries(memberResult.labels).map(
    ([memberId, label]) => ({
      userId: memberId,
      label,
    })
  )
  const activeState = statusOptions.find(
    (option) => option.value === resolved.headingValue
  )
  const description =
    resolved.headingValue === 'all'
      ? 'Every issue in this organization, whatever its state.'
      : `Issues in ${activeState?.label ?? resolved.headingValue}.`
  const canCreate = canAccess(access, 'issues.create')

  return (
    <Page>
      <IssueFilterBar
        titleView={
          <ViewHeading
            label="Issues"
            paramKey="view"
            basePath="/issues"
            defaultValue="all"
            value={params.view ?? 'all'}
            views={[
              { value: 'all', label: 'All Issues', href: '/issues' },
              { value: 'mine', label: 'My Issues', href: '/issues?view=mine' },
              {
                value: 'created',
                label: 'Created by me',
                href: '/issues?view=created',
              },
            ]}
          />
        }
        description={description}
        primaryLabel={canCreate ? 'New issue' : undefined}
        primaryHref={canCreate ? '/issues/new' : undefined}
        action="/issues"
        values={values}
        groupBy={filters.groupBy}
        projects={projectList.data?.data ?? []}
        labels={labelList.data?.data ?? []}
        members={memberOptions}
        states={stateOptions.states.map((state) => ({
          key: state.key,
          label: state.name,
        }))}
        statusOptions={statusOptions}
        defaultStatus="all"
        filter={filters.filter}
        display={filters.display}
        orgId={orgId}
        userId={userId}
        canCreate={canCreate}
      />

      {chromeError ? (
        <div className="mb-4">
          <Callout
            tone="negative"
            role="alert"
            label="Some issue data could not be loaded"
          >
            {chromeError.message}
          </Callout>
        </div>
      ) : null}

      <Card className="py-2">
        <CardContent className="px-0">
          <Suspense
            fallback={
              <DataTableSkeleton columns={ISSUE_SKELETON_COLUMNS} card={false} />
            }
          >
            <IssuesData
              query={query}
              groupBy={filters.groupBy}
              display={filters.display}
              paginationHref={paginationHref}
            />
          </Suspense>
        </CardContent>
      </Card>

      {canAccessModule(access, 'delivery') &&
      canAccess(access, 'delivery.view') ? (
        <div className="mt-8">
          <Card>
            <CardHeader>
              <CardTitle>Active now</CardTitle>
            </CardHeader>
            <CardContent>
              <Suspense fallback={null}>
                <AgentSessionsData orgId={orgId} limit={5} />
              </Suspense>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </Page>
  )
}
