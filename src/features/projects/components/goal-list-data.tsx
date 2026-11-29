import Link from 'next/link'
import type { GoalDetail } from '@876/projects/contracts'
import { ChevronRight } from '@/components/ui/icons'
import { formatDate } from '@/features/projects/format-date'

import { loadMemberLabels } from '@/features/projects/member-labels'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { GoalFilterBar } from '@/features/projects/components/goal-filter-bar'
import type { GoalFilterStatus } from '@/features/projects/goal-filters'
import { StatusChip, type StatusTone } from '@/design-system/data/status-dot'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { ProjectsTableRow } from '@/design-system/data/projects-table-row'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import type { GoalStatus } from '@/types/planning'

function goalTone(status: string): StatusTone {
  if (status === 'completed') return 'positive'
  if (status === 'canceled') return 'neutral'
  return 'info'
}

function goalLabel(status: string): string {
  return status.charAt(0).toUpperCase() + status.slice(1)
}

export async function GoalListData({
  project,
  status,
  filterStatus,
}: {
  project?: string
  status?: GoalStatus
  filterStatus: GoalFilterStatus
}) {
  const { orgId } = await requireProjectsContext()
  const [projectList, members] = await Promise.all([
    projects.projects.list(orgId, { limit: 100 }),
    loadMemberLabels(orgId),
  ])

  const goals = project
    ? await projects.goals.list(orgId, project, { status })
    : await projects.goals.listAll(orgId, { status })

  const loadError = goals.error ?? projectList.error ?? members.error
  const rows = goals.data?.data ?? []
  const projectNames = new Map(
    (projectList.data?.data ?? []).map((entry) => [entry.id, entry.name])
  )
  // Columns that carry no signal across the rows are folded away.
  const hasTarget = rows.some((goal) => goal.targetDate !== null)
  const uniqueProjects = new Set(rows.map((goal) => goal.projectId))
  const uniqueStatuses = new Set(rows.map((goal) => goal.status))
  const foldProject =
    Boolean(project) || (rows.length >= 2 && uniqueProjects.size === 1)
  const foldStatus = rows.length >= 2 && uniqueStatuses.size === 1
  const foldedSummary = [
    foldProject && rows[0]
      ? (projectNames.get(rows[0].projectId) ?? rows[0].projectId)
      : null,
    foldStatus && rows[0] ? `All ${goalLabel(rows[0].status)}` : null,
  ]
    .filter(Boolean)
    .join(' · ')

  const columns = [
    { key: 'goal', header: 'Goal' },
    ...(!foldProject ? [{ key: 'project', header: 'Project' }] : []),
    ...(!foldStatus ? [{ key: 'status', header: 'Status' }] : []),
    { key: 'owner', header: 'Owner' },
    ...(hasTarget ? [{ key: 'target', header: 'Target' }] : []),
  ]

  return (
    <div className="flex flex-col gap-3">
      <GoalFilterBar
        projects={projectList.data?.data ?? []}
        project={project ?? ''}
        status={filterStatus}
      />
      {loadError ? (
        <ProjectsNotice
          title="Some goal data could not be loaded"
          description={loadError.message}
        />
      ) : null}
      <ProjectsTableCard
        ariaLabel="Goals"
        description={foldedSummary || undefined}
        footer={`${rows.length} goals in this view`}
      >
        <div className="hidden sm:block">
          <ProjectsTable caption="Goals" columns={columns}>
            {rows.length === 0 ? (
              <ProjectsTableEmpty
                colSpan={columns.length}
                title="No goals in this view"
                description="Goals group issues into a shippable scope with a target date."
                action={
                  <ProjectsButton
                    href="/goals/new"
                    variant="ghost"
                    size="sm"
                  >
                    New goal
                  </ProjectsButton>
                }
              />
            ) : (
              rows.map((goal) => (
                <GoalRow
                  key={goal.id}
                  goal={goal}
                  projectName={
                    projectNames.get(goal.projectId) ?? goal.projectId
                  }
                  owner={
                    goal.ownerUserId
                      ? (members.labels[goal.ownerUserId] ??
                        goal.ownerUserId)
                      : null
                  }
                  showProject={!foldProject}
                  showStatus={!foldStatus}
                  showTarget={hasTarget}
                />
              ))
            )}
          </ProjectsTable>
        </div>
        <div className="sm:hidden">
          {rows.length === 0 ? (
            <div className="flex flex-col items-center gap-1.5 px-4 py-10 text-center">
              <p className="text-fg text-small font-medium">
                No goals in this view
              </p>
              <div className="mt-2.5">
                <ProjectsButton
                  href="/goals/new"
                  variant="ghost"
                  size="sm"
                >
                  New goal
                </ProjectsButton>
              </div>
            </div>
          ) : (
            <ul className="m-0 list-none p-0">
              {rows.map((goal) => {
                const projName =
                  projectNames.get(goal.projectId) ?? goal.projectId
                const metaItems = goal.summary
                  ? [goal.summary]
                  : [
                      !foldProject ? projName : null,
                      goal.targetDate ? formatDate(goal.targetDate) : null,
                    ].filter((part): part is string => Boolean(part))
                return (
                  <li
                    key={goal.id}
                    className="ds-mrow"
                    data-meta-ready="true"
                  >
                    <div className="ds-mrow-lead">
                      <Link
                        href={`/goals/${encodeURIComponent(goal.id)}`}
                        className="focus-visible:outline-info block truncate rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2"
                      >
                        {goal.name}
                      </Link>
                    </div>
                    {metaItems.length > 0 ? (
                      <div className="ds-mrow-meta">
                        {metaItems.map((part, index) => (
                          <span key={index}>{part}</span>
                        ))}
                      </div>
                    ) : null}
                    {goal.status !== 'open' ? (
                      <div className="ds-mrow-trailing">
                        <StatusChip tone={goalTone(goal.status)}>
                          {goalLabel(goal.status)}
                        </StatusChip>
                      </div>
                    ) : null}
                    <ChevronRight
                      aria-hidden="true"
                      className="ds-mrow-chevron size-4"
                    />
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </ProjectsTableCard>
    </div>
  )
}

function GoalRow({
  goal,
  projectName,
  owner,
  showProject,
  showStatus,
  showTarget,
}: {
  goal: GoalDetail
  projectName: string
  owner: string | null
  showProject: boolean
  showStatus: boolean
  showTarget: boolean
}) {
  const href = `/goals/${encodeURIComponent(goal.id)}`
  return (
    <ProjectsTableRow href={href}>
      <td>
        <Link
          href={href}
          className="projects-cell-title focus-visible:outline-info rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {goal.name}
        </Link>
        {goal.summary ? (
          <div className="projects-cell-meta line-clamp-1">{goal.summary}</div>
        ) : (
          <div className="projects-cell-meta font-mono">{goal.key}</div>
        )}
      </td>
      {showProject ? (
        <td className="text-fg-body text-small max-w-44 truncate">
          {projectName}
        </td>
      ) : null}
      {showStatus ? (
        <td>
          {goal.status === 'open' ? (
            <span className="text-fg-muted text-small">
              {goalLabel(goal.status)}
            </span>
          ) : (
            <StatusChip hideNormalOnPhone tone={goalTone(goal.status)}>
              {goalLabel(goal.status)}
            </StatusChip>
          )}
        </td>
      ) : null}
      <td>
        {owner ? (
          <span className="text-fg-body text-small">{owner}</span>
        ) : (
          <span className="text-fg-muted text-small">Unassigned</span>
        )}
      </td>
      {showTarget ? (
        <td className="text-fg-body text-small tabular-nums">
          {goal.targetDate ? (
            formatDate(goal.targetDate)
          ) : (
            <span className="text-fg-muted">—</span>
          )}
        </td>
      ) : null}
    </ProjectsTableRow>
  )
}
