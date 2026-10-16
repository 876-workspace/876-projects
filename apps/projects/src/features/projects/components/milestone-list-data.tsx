import Link from 'next/link'
import type { MilestoneDetail } from '@876/projects/contracts'
import { formatDate } from '@876/projects-ui/format-date'

import { loadMemberLabels } from '@/features/projects/member-labels'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { MilestoneFilterBar } from '@/features/projects/components/milestone-filter-bar'
import type { MilestoneFilterStatus } from '@/features/projects/milestone-filters'
import { StatusDot, type StatusTone } from '@/design-system/data/status-dot'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import type { MilestoneStatus } from '@/types/planning'

function milestoneTone(status: string): StatusTone {
  if (status === 'completed') return 'positive'
  if (status === 'canceled') return 'neutral'
  return 'info'
}

function milestoneLabel(status: string): string {
  return status.charAt(0).toUpperCase() + status.slice(1)
}

function projectInitials(name: string): string {
  const words = name.split(/\s+/).filter(Boolean)
  if (words.length === 0) return '–'
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase()
  return `${words[0]![0]}${words[1]![0]}`.toUpperCase()
}

export async function MilestoneListData({
  project,
  status,
  filterStatus,
}: {
  project?: string
  status?: MilestoneStatus
  filterStatus: MilestoneFilterStatus
}) {
  const { orgId } = await requireProjectsContext()
  const [projectList, members] = await Promise.all([
    projects.projects.list(orgId, { limit: 100 }),
    loadMemberLabels(orgId),
  ])

  const milestones = project
    ? await projects.milestones.list(orgId, project, { status })
    : await projects.milestones.listAll(orgId, { status })

  const loadError = milestones.error ?? projectList.error ?? members.error
  const rows = milestones.data?.data ?? []
  const projectNames = new Map(
    (projectList.data?.data ?? []).map((entry) => [entry.id, entry.name])
  )
  // A column no row fills earns no space.
  const hasTarget = rows.some((milestone) => milestone.targetDate !== null)
  const columns = [
    { key: 'milestone', header: 'Milestone' },
    { key: 'project', header: 'Project' },
    { key: 'status', header: 'Status' },
    { key: 'owner', header: 'Owner' },
    ...(hasTarget ? [{ key: 'target', header: 'Target' }] : []),
  ]

  return (
    <div className="flex flex-col gap-3">
      <MilestoneFilterBar
        projects={projectList.data?.data ?? []}
        project={project ?? ''}
        status={filterStatus}
      />
      {loadError ? (
        <ProjectsNotice
          title="Some milestone data could not be loaded"
          description={loadError.message}
        />
      ) : null}
      <ProjectsTableCard
        ariaLabel="Milestones"
        footer={`${rows.length} milestones in this view`}
      >
        <div className="hidden sm:block">
          <ProjectsTable caption="Milestones" columns={columns}>
            {rows.length === 0 ? (
              <ProjectsTableEmpty
                colSpan={columns.length}
                title="No milestones in this view"
                description="Milestones group issues into a shippable scope with a target date."
                action={
                  <ProjectsButton
                    href="/milestones/new"
                    variant="ghost"
                    size="sm"
                  >
                    New milestone
                  </ProjectsButton>
                }
              />
            ) : (
              rows.map((milestone) => (
                <MilestoneRow
                  key={milestone.id}
                  milestone={milestone}
                  projectName={
                    projectNames.get(milestone.projectId) ?? milestone.projectId
                  }
                  owner={
                    milestone.ownerUserId
                      ? (members.labels[milestone.ownerUserId] ??
                        milestone.ownerUserId)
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
              <p className="text-fg text-[13px] font-medium">
                No milestones in this view
              </p>
              <div className="mt-2.5">
                <ProjectsButton
                  href="/milestones/new"
                  variant="ghost"
                  size="sm"
                >
                  New milestone
                </ProjectsButton>
              </div>
            </div>
          ) : (
            <ul className="divide-line divide-y">
              {rows.map((milestone) => (
                <li key={milestone.id} className="px-4 py-3">
                  <Link
                    href={`/milestones/${encodeURIComponent(milestone.id)}`}
                    className="focus-visible:outline-info text-fg rounded-sm text-[13px] font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    {milestone.name}
                  </Link>
                  {milestone.summary ? (
                    <p className="text-fg-muted mt-1 line-clamp-2 text-[11.5px]">
                      {milestone.summary}
                    </p>
                  ) : null}
                  <div className="mt-1.5 flex min-w-0 items-center gap-2">
                    <StatusDot tone={milestoneTone(milestone.status)}>
                      {milestoneLabel(milestone.status)}
                    </StatusDot>
                    <span className="text-fg-muted min-w-0 truncate text-[11.5px] whitespace-nowrap">
                      {projectNames.get(milestone.projectId) ??
                        milestone.projectId}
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

function MilestoneRow({
  milestone,
  projectName,
  owner,
  showTarget,
}: {
  milestone: MilestoneDetail
  projectName: string
  owner: string | null
  showTarget: boolean
}) {
  return (
    <tr>
      <td>
        <Link
          href={`/milestones/${encodeURIComponent(milestone.id)}`}
          className="focus-visible:outline-info text-fg rounded-sm text-[12.5px] font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {milestone.name}
        </Link>
        {milestone.summary ? (
          <div className="text-fg-muted mt-1 line-clamp-1 text-[11.5px]">
            {milestone.summary}
          </div>
        ) : (
          <div className="text-fg-muted mt-1 font-mono text-[10px]">
            {milestone.key}
          </div>
        )}
      </td>
      <td>
        <span className="border-line bg-surface inline-flex h-7 max-w-44 items-center gap-1.5 rounded-lg border pr-2.5 pl-1 text-[12px] font-medium whitespace-nowrap">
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
        <StatusDot tone={milestoneTone(milestone.status)}>
          {milestoneLabel(milestone.status)}
        </StatusDot>
      </td>
      <td>
        {owner ? (
          <span className="text-[12.5px]">{owner}</span>
        ) : (
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="border-fg-subtle/50 flex size-5 items-center justify-center rounded-full border border-dashed text-[10px]"
            />
            <span className="text-fg-muted text-[12.5px]">Unassigned</span>
          </span>
        )}
      </td>
      {showTarget ? (
        <td className="text-[12.5px] tabular-nums">
          {milestone.targetDate ? (
            formatDate(milestone.targetDate)
          ) : (
            <span className="text-fg-muted">No date</span>
          )}
        </td>
      ) : null}
    </tr>
  )
}
