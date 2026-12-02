import { Plus } from '@/components/ui/icons'
import type { Metadata } from 'next'
import { Suspense } from 'react'

import { IssueFilterBar } from '@/features/projects/components/issue-filter-bar'
import { IssuesData } from '@/features/projects/components/issues-data'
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
import { ProjectsTableSkeleton } from '@/design-system/data/projects-table'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import type { IssueSearchParams } from '@/types/issues'

export const metadata: Metadata = { title: 'Issues' }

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
  const resolved = resolveIssueStatus(filters.values.status ?? 'active', states)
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
    ([userId, label]) => ({
      userId,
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

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        title="Issues"
        description={description}
        actions={
          <>
            <ProjectsFilterSelect
              options={statusOptions.map((option) => ({
                value: option.value,
                label:
                  option.value === 'all'
                    ? 'State: All'
                    : `State: ${option.label}`,
                href: `/issues?status=${option.value}`,
              }))}
              value={resolved.headingValue}
              ariaLabel="Filter by workflow state"
              paramKey="status"
              defaultValue="active"
            />
            {canAccess(access, 'issues.create') ? (
              <ProjectsButton href="/issues/new">
                <Plus aria-hidden="true" />
                New issue
              </ProjectsButton>
            ) : null}
          </>
        }
      />
      <div className="mt-5">
        <ProjectsTableCard
          ariaLabel="Issues"
          toolbar={
            <IssueFilterBar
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
              filter={filters.filter}
              display={filters.display}
              orgId={orgId}
              userId={userId}
              canCreate={canAccess(access, 'issues.create')}
            />
          }
        >
          {chromeError ? (
            <div className="mb-3">
              <ProjectsNotice
                title="Some issue data could not be loaded"
                description={chromeError.message}
              />
            </div>
          ) : null}
          <Suspense fallback={<ProjectsTableSkeleton rows={6} columns={6} />}>
            <IssuesData
              query={query}
              groupBy={filters.groupBy}
              display={filters.display}
              paginationHref={paginationHref}
            />
          </Suspense>
        </ProjectsTableCard>
      </div>
    </div>
  )
}
