import Link from 'next/link'
import type { MilestoneDetail } from '@876/projects/contracts'
import { formatDate } from '@876/projects-ui/format-date'

import { loadMemberLabels } from '@/features/projects/member-labels'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { PhaseFilterBar } from '@/features/projects/components/phase-filter-bar'
import { StatusDot, type StatusTone } from '@/design-system/data/status-dot'
import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import type { PhaseStatus } from '@/types/planning'

function phaseTone(status: string): StatusTone {
  if (status === 'completed') return 'positive'
  if (status === 'canceled') return 'neutral'
  return 'info'
}

function phaseLabel(status: string): string {
  return status.charAt(0).toUpperCase() + status.slice(1)
}

export async function PhaseListData({
  project,
  status,
}: {
  project?: string
  status?: PhaseStatus
}) {
  const { orgId } = await requireProjectsContext()
  const [projectList, members] = await Promise.all([
    projects.projects.list(orgId, { limit: 100 }),
    loadMemberLabels(orgId),
  ])

  const phases = project
    ? await projects.milestones.list(orgId, project, { status })
    : await projects.milestones.listAll(orgId, { status })

  const loadError = phases.error ?? projectList.error ?? members.error
  const rows = phases.data?.data ?? []
  const projectNames = new Map(
    (projectList.data?.data ?? []).map((entry) => [entry.id, entry.name])
  )

  return (
    <div className="flex flex-col gap-3">
      <PhaseFilterBar
        projects={projectList.data?.data ?? []}
        project={project ?? ''}
        status={status ?? 'all'}
      />
      {loadError ? (
        <ProjectsNotice
          title="Some phase data could not be loaded"
          description={loadError.message}
        />
      ) : null}
      <div className="min-w-0">
        <div className="hidden overflow-x-auto sm:block">
          <ProjectsTable
            caption="Phases"
            columns={[
              { key: 'phase', header: 'Phase' },
              { key: 'project', header: 'Project' },
              { key: 'status', header: 'Status' },
              { key: 'owner', header: 'Owner' },
              { key: 'target', header: 'Target' },
            ]}
          >
            {rows.length === 0 ? (
              <ProjectsTableEmpty colSpan={5} title="No phases yet." />
            ) : (
              rows.map((phase) => (
                <PhaseRow
                  key={phase.id}
                  phase={phase}
                  projectName={
                    projectNames.get(phase.projectId) ?? phase.projectId
                  }
                  owner={
                    phase.ownerUserId
                      ? (members.labels[phase.ownerUserId] ?? phase.ownerUserId)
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
              No phases yet.
            </p>
          ) : (
            <ul className="divide-line divide-y">
              {rows.map((phase) => (
                <li key={phase.id} className="px-4 py-3">
                  <Link
                    href={`/phases/${encodeURIComponent(phase.id)}`}
                    className="focus-visible:outline-info text-fg rounded-sm text-[13px] font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    {phase.name}
                  </Link>
                  {phase.summary ? (
                    <p className="text-fg-muted mt-1 line-clamp-2 text-[11.5px]">
                      {phase.summary}
                    </p>
                  ) : null}
                  <div className="mt-1.5 flex items-center gap-2">
                    <StatusDot tone={phaseTone(phase.status)}>
                      {phaseLabel(phase.status)}
                    </StatusDot>
                    <span className="text-fg-muted text-[11.5px]">
                      {projectNames.get(phase.projectId) ?? phase.projectId}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}

function PhaseRow({
  phase,
  projectName,
  owner,
}: {
  phase: MilestoneDetail
  projectName: string
  owner: string
}) {
  return (
    <tr>
      <td>
        <Link
          href={`/phases/${encodeURIComponent(phase.id)}`}
          className="focus-visible:outline-info text-fg rounded-sm text-[12.5px] font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {phase.name}
        </Link>
        {phase.summary ? (
          <div className="text-fg-muted mt-1 line-clamp-1 text-[11.5px]">
            {phase.summary}
          </div>
        ) : (
          <div className="text-fg-subtle mt-1 font-mono text-[10px]">
            {phase.key}
          </div>
        )}
      </td>
      <td className="text-[12.5px]">{projectName}</td>
      <td>
        <StatusDot tone={phaseTone(phase.status)}>
          {phaseLabel(phase.status)}
        </StatusDot>
      </td>
      <td className="text-[12.5px]">{owner}</td>
      <td className="text-[12.5px] tabular-nums">
        {formatDate(phase.targetDate)}
      </td>
    </tr>
  )
}
