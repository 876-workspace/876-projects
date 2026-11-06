import { Plus } from '@/components/ui/icons'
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
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsFilterSelect } from '@/design-system/primitives/projects-filter-select'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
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
    ([userId, label]) => ({
      userId,
      label,
    })
  )

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        title="Board"
        description="Drag work between states, or group it another way."
        actions={
          <>
            <ProjectsFilterSelect
              options={statusOptions.map((option) => ({
                value: option.value,
                label:
                  option.value === 'all'
                    ? 'State: All'
                    : `State: ${option.label}`,
                href:
                  option.value === 'active'
                    ? '/board'
                    : `/board?status=${option.value}`,
              }))}
              value={resolved.headingValue}
              ariaLabel="Filter by workflow state"
              paramKey="status"
              defaultValue="active"
            />
            <ProjectsButton href="/issues/new">
              <Plus aria-hidden="true" />
              New issue
            </ProjectsButton>
          </>
        }
      />
      <div className="mt-4">
        <IssueFilterBar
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
          filter={filters.filter}
          display={display}
          orgId={orgId}
          userId={userId}
          allowUngrouped={false}
          canCreate={canAccess(access, 'issues.create')}
        />
      </div>
      {chromeError ? (
        <div className="mb-3">
          <ProjectsNotice
            title="Some board data could not be loaded"
            description={chromeError.message}
          />
        </div>
      ) : null}
      <Suspense
        fallback={
          <div className="flex gap-3" aria-label="Loading board">
            {[0, 1, 2, 3].map((column) => (
              <div key={column} className="flex w-72 flex-col gap-1.5">
                <ProjectsSkeleton className="h-8 w-full rounded-[16px]" />
                <ProjectsSkeleton className="h-24 w-full rounded-[14px]" />
                <ProjectsSkeleton className="h-24 w-full rounded-[14px]" />
              </div>
            ))}
          </div>
        }
      >
        <BoardData query={query} groupBy={filters.groupBy} display={display} />
      </Suspense>
    </div>
  )
}
