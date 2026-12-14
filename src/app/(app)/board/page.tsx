import type { Metadata } from 'next'
import { Suspense } from 'react'

import { BoardData } from '@/features/projects/components/board-data'
import { IssueFilterBar } from '@/features/projects/components/issue-filter-bar'
import { parseIssueFilters } from '@/features/projects/issue-filters'
import { loadMemberLabels } from '@/features/projects/member-labels'
import {
  buildIssueStatusOptions,
  loadWorkflowStateOptions,
  resolveIssueStatus,
} from '@/features/projects/workflow-state-options'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { Callout } from '@/design-system/data/callout'
import { Skeleton } from '@/design-system/data/skeleton'
import { Page } from '@/design-system/layout/page'
import type { IssueGroupBy, IssueSearchParams } from '@/types/issues'

export const metadata: Metadata = { title: 'Board' }

type Props = { searchParams: Promise<IssueSearchParams> }

export default async function BoardPage({ searchParams }: Props) {
  const access = await requireAppAccess({
    module: 'issues',
    permission: 'issues.view',
  })
  const { orgId, userId } = await requireProjectsContext()
  const filters = parseIssueFilters(await searchParams)
  // The board always groups: an ungrouped URL renders the status columns,
  // so the filter reflects that instead of a blank selection.
  const groupBy: IssueGroupBy =
    filters.groupBy === 'none' ? 'status' : filters.groupBy
  const display = { ...filters.display, group: groupBy }
  const [stateOptions, projectList, labelList, memberResult] =
    await Promise.all([
      loadWorkflowStateOptions(orgId),
      projects.projects.list(orgId, { limit: 100 }),
      projects.labels.list(orgId),
      loadMemberLabels(orgId),
    ])
  const resolved = resolveIssueStatus(
    filters.values.status,
    stateOptions.states
  )
  const statusOptions = buildIssueStatusOptions(stateOptions.scopedStates)
  const query = { ...filters.query, status: resolved.queryStatus }
  const values = { ...filters.values, status: resolved.headingValue }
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
  const canCreate = canAccess(access, 'issues.create')

  return (
    <Page>
      <IssueFilterBar
        title="Board"
        description="Drag work between states or use Group by to arrange horizontal swimlanes."
        primaryLabel={canCreate ? 'New issue' : undefined}
        primaryHref={canCreate ? '/issues/new' : undefined}
        action="/board"
        values={values}
        groupBy={groupBy}
        projects={projectList.data?.data ?? []}
        labels={labelList.data?.data ?? []}
        members={memberOptions}
        states={stateOptions.states.map((state) => ({
          key: state.key,
          label: state.name,
        }))}
        statusOptions={statusOptions}
        defaultStatus="active"
        filter={filters.filter}
        display={display}
        orgId={orgId}
        userId={userId}
        allowUngrouped={false}
        canCreate={canCreate}
      />

      {chromeError ? (
        <div className="mb-4">
          <Callout
            tone="negative"
            role="alert"
            label="Some board data could not be loaded"
          >
            {chromeError.message}
          </Callout>
        </div>
      ) : null}

      <Suspense
        fallback={
          <div className="flex gap-3" aria-label="Loading board">
            {[0, 1, 2, 3].map((column) => (
              <div key={column} className="flex w-72 flex-col gap-1.5">
                <Skeleton className="h-8 w-full rounded-[16px]" />
                <Skeleton className="h-24 w-full rounded-[14px]" />
                <Skeleton className="h-24 w-full rounded-[14px]" />
              </div>
            ))}
          </div>
        }
      >
        <BoardData query={query} groupBy={filters.groupBy} display={display} />
      </Suspense>
    </Page>
  )
}
