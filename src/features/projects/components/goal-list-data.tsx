import Link from 'next/link'
import type { GoalDetail } from '@876/projects/contracts'
import { formatDate } from '@/features/projects/format-date'

import { loadMemberLabels } from '@/features/projects/member-labels'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { GoalFilterBar } from '@/features/projects/components/goal-filter-bar'
import type { GoalFilterStatus } from '@/features/projects/goal-filters'
import { StatusDot, type StatusTone } from '@/design-system/data/status-dot'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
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

function projectInitials(name: string): string {
  const words = name.split(/\s+/).filter(Boolean)
  if (words.length === 0) return '–'
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase()
  return `${words[0]![0]}${words[1]![0]}`.toUpperCase()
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
  // A column no row fills earns no space.
  const hasTarget = rows.some((goal) => goal.targetDate !== null)
  const columns = [
    { key: 'goal', header: 'Goal' },
    { key: 'project', header: 'Project' },
    { key: 'status', header: 'Status' },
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
            <ul className="divide-line divide-y">
              {rows.map((goal) => (
                <li key={goal.id} className="px-4 py-3">
                  <Link
                    href={`/goals/${encodeURIComponent(goal.id)}`}
                    className="focus-visible:outline-info text-fg text-small rounded-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    {goal.name}
                  </Link>
                  {goal.summary ? (
                    <p className="text-fg-muted text-caption mt-1 line-clamp-2">
                      {goal.summary}
                    </p>
                  ) : null}
                  <div className="mt-1.5 flex min-w-0 items-center gap-2">
                    <StatusDot tone={goalTone(goal.status)}>
                      {goalLabel(goal.status)}
                    </StatusDot>
                    <span className="text-fg-muted text-caption min-w-0 truncate whitespace-nowrap">
                      {projectNames.get(goal.projectId) ??
                        goal.projectId}
                    </span>
                  </div>
                </li>
              ))}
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
  showTarget,
}: {
  goal: GoalDetail
  projectName: string
  owner: string | null
  showTarget: boolean
}) {
  return (
    <tr>
      <td>
        <Link
          href={`/goals/${encodeURIComponent(goal.id)}`}
          className="focus-visible:outline-info text-fg text-small rounded-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {goal.name}
        </Link>
        {goal.summary ? (
          <div className="text-fg-muted text-caption mt-1 line-clamp-1">
            {goal.summary}
          </div>
        ) : (
          <div className="text-fg-muted mt-1 font-mono text-[10px]">
            {goal.key}
          </div>
        )}
      </td>
      <td>
        <span className="border-line bg-surface text-caption inline-flex h-7 max-w-44 items-center gap-1.5 rounded-lg border pr-2.5 pl-1 font-medium whitespace-nowrap">
          <span
            aria-hidden="true"
            className="bg-surface-2 text-fg-muted flex size-4 shrink-0 items-center justify-center rounded text-[8px] font-semibold"
          >
            {projectInitials(projectName)}
          </span>
          <span className="min-w-0 truncate">{projectName}</span>
        </span>
      </td>
      <td>
        <StatusDot tone={goalTone(goal.status)}>
          {goalLabel(goal.status)}
        </StatusDot>
      </td>
      <td>
        {owner ? (
          <span className="text-small">{owner}</span>
        ) : (
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="border-fg-subtle/50 flex size-5 items-center justify-center rounded-full border border-dashed text-[10px]"
            />
            <span className="text-fg-muted text-small">Unassigned</span>
          </span>
        )}
      </td>
      {showTarget ? (
        <td className="text-small tabular-nums">
          {goal.targetDate ? (
            formatDate(goal.targetDate)
          ) : (
            <span className="text-fg-muted">No date</span>
          )}
        </td>
      ) : null}
    </tr>
  )
}
