import Link from 'next/link'
import { formatDate } from '@876/projects-ui/format-date'

import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { StatusChip, type StatusTone } from '@/design-system/data/status-dot'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { ProjectsTableRow } from '@/design-system/data/projects-table-row'
import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import type { CycleStatus } from '@/types/planning'

const STATUS_TONE: Record<CycleStatus, StatusTone> = {
  active: 'info',
  upcoming: 'neutral',
  completed: 'positive',
}

const STATUS_LABEL: Record<CycleStatus, string> = {
  active: 'Active',
  upcoming: 'Upcoming',
  completed: 'Completed',
}

export async function CycleListData({
  project,
  status,
}: {
  project?: string
  status?: CycleStatus
}) {
  const { orgId } = await requireProjectsContext()
  const [projectList, cycles] = await Promise.all([
    projects.projects.list(orgId, { limit: 100 }),
    projects.cycles.list(orgId, {
      ...(project ? { projectId: project } : {}),
      ...(status ? { status } : {}),
    }),
  ])

  const loadError = cycles.error ?? projectList.error
  const projectNames = new Map(
    (projectList.data?.data ?? []).map((entry) => [entry.id, entry.name])
  )
  const rows = cycles.data?.data ?? []

  return (
    <div className="flex flex-col gap-3">
      {loadError ? (
        <ProjectsNotice
          title="Some cycle data could not be loaded"
          description={loadError.message}
        />
      ) : null}
      <ProjectsTableCard
        ariaLabel="Cycles"
        description="Iteration scope, dates, and completion."
        footer={`${rows.length} cycles in this view`}
      >
        <div className="hidden overflow-x-auto sm:block">
          <ProjectsTable
            caption="Cycles"
            columns={[
              { key: 'cycle', header: 'Cycle' },
              { key: 'project', header: 'Project' },
              { key: 'status', header: 'Status' },
              { key: 'dates', header: 'Dates' },
              { key: 'progress', header: 'Progress' },
            ]}
          >
            {rows.length === 0 ? (
              <ProjectsTableEmpty colSpan={5} title="No cycles found." />
            ) : (
              rows.map((cycle) => (
                <ProjectsTableRow
                  key={cycle.id}
                  href={`/cycles/${encodeURIComponent(cycle.id)}`}
                >
                  <td>
                    <Link
                      href={`/cycles/${encodeURIComponent(cycle.id)}`}
                      className="focus-visible:outline-info text-fg rounded-sm text-[12.5px] font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                    >
                      {cycle.name}
                    </Link>
                  </td>
                  <td className="text-[12.5px]">
                    {cycle.projectId
                      ? (projectNames.get(cycle.projectId) ?? cycle.projectId)
                      : '—'}
                  </td>
                  <td>
                    <StatusChip tone={STATUS_TONE[cycle.status]}>
                      {STATUS_LABEL[cycle.status]}
                    </StatusChip>
                  </td>
                  <td className="text-[12.5px] tabular-nums">
                    {formatDate(cycle.startsAt)} → {formatDate(cycle.endsAt)}
                  </td>
                  <td className="text-[12.5px] tabular-nums">
                    {cycle.progress.completed}/{cycle.progress.total}
                  </td>
                </ProjectsTableRow>
              ))
            )}
          </ProjectsTable>
        </div>
        <div className="divide-line border-line divide-y border-y sm:hidden">
          {rows.length === 0 ? (
            <p className="text-fg-muted px-4 py-8 text-center text-[12.5px]">
              No cycles found.
            </p>
          ) : (
            <ul className="divide-line divide-y">
              {rows.map((cycle) => (
                <li key={cycle.id} className="py-3">
                  <Link
                    href={`/cycles/${encodeURIComponent(cycle.id)}`}
                    className="focus-visible:outline-info text-fg rounded-sm text-[13px] font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    {cycle.name}
                  </Link>
                  <div className="mt-1.5 flex items-center gap-2">
                    <StatusChip tone={STATUS_TONE[cycle.status]}>
                      {STATUS_LABEL[cycle.status]}
                    </StatusChip>
                    <span className="text-fg-muted text-[11.5px] tabular-nums">
                      {cycle.progress.completed}/{cycle.progress.total}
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
