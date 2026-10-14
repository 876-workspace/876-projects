import Link from 'next/link'
import type { MilestoneDetail } from '@876/projects/contracts'
import { formatDate } from '@876/projects-ui/format-date'

import { loadMemberLabels } from '@/features/projects/member-labels'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { MilestoneFilterBar } from '@/features/projects/components/milestone-filter-bar'
import type { MilestoneFilterStatus } from '@/features/projects/milestone-filters'
import { StatusDot, type StatusTone } from '@/design-system/data/status-dot'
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
          <ProjectsTable
            caption="Milestones"
            columns={[
              { key: 'milestone', header: 'Milestone' },
              { key: 'project', header: 'Project' },
              { key: 'status', header: 'Status' },
              { key: 'owner', header: 'Owner' },
              { key: 'target', header: 'Target' },
            ]}
          >
            {rows.length === 0 ? (
              <ProjectsTableEmpty colSpan={5} title="No milestones yet." />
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
                      : 'Unassigned'
                  }
                />
              ))
            )}
          </ProjectsTable>
        </div>
        <div className="sm:hidden">
          {rows.length === 0 ? (
            <p className="text-fg-muted px-4 py-8 text-center text-[12.5px]">
              No milestones yet.
            </p>
          ) : (
            <ul className="divide-line divide-y">
              {rows.map((milestone) => (
                <li key={milestone.id} className="px-4 py-3">
                  <Link
                    href={`/milestones/${encodeURIComponent(milestone.id)}`}
                    className="focus-visible:outline-info text-fg rounded-sm text-[13px] font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    {milestone.name}
                  </Link>
                  {milestone.summary ? (
                    <p className="text-fg-muted mt-1 line-clamp-2 text-[11.5px]">
                      {milestone.summary}
                    </p>
                  ) : null}
                  <div className="mt-1.5 flex items-center gap-2">
                    <StatusDot tone={milestoneTone(milestone.status)}>
                      {milestoneLabel(milestone.status)}
                    </StatusDot>
                    <span className="text-fg-muted text-[11.5px]">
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
}: {
  milestone: MilestoneDetail
  projectName: string
  owner: string
}) {
  return (
    <tr>
      <td>
        <Link
          href={`/milestones/${encodeURIComponent(milestone.id)}`}
          className="focus-visible:outline-info text-fg rounded-sm text-[12.5px] font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {milestone.name}
        </Link>
        {milestone.summary ? (
          <div className="text-fg-muted mt-1 line-clamp-1 text-[11.5px]">
            {milestone.summary}
          </div>
        ) : (
          <div className="text-fg-subtle mt-1 font-mono text-[10px]">
            {milestone.key}
          </div>
        )}
      </td>
      <td className="text-[12.5px]">{projectName}</td>
      <td>
        <StatusDot tone={milestoneTone(milestone.status)}>
          {milestoneLabel(milestone.status)}
        </StatusDot>
      </td>
      <td className="text-[12.5px]">{owner}</td>
      <td className="text-[12.5px] tabular-nums">
        {formatDate(milestone.targetDate)}
      </td>
    </tr>
  )
}
