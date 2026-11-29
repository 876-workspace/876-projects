import Link from 'next/link'
import { ChevronRight } from '@/components/ui/icons'
import { formatDate } from '@/features/projects/format-date'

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
  const uniqueProjects = new Set(rows.map((cycle) => cycle.projectId ?? ''))
  const uniqueStatuses = new Set(rows.map((cycle) => cycle.status))
  const foldProject =
    Boolean(project) || (rows.length >= 2 && uniqueProjects.size === 1)
  const foldStatus =
    Boolean(status) || (rows.length >= 2 && uniqueStatuses.size === 1)
  const foldedSummary = [
    foldProject && rows[0]?.projectId
      ? (projectNames.get(rows[0].projectId) ?? rows[0].projectId)
      : null,
    foldStatus && rows[0] ? `All ${STATUS_LABEL[rows[0].status]}` : null,
  ]
    .filter(Boolean)
    .join(' · ')
  const columns = [
    { key: 'cycle', header: 'Cycle' },
    ...(!foldProject ? [{ key: 'project', header: 'Project' }] : []),
    ...(!foldStatus ? [{ key: 'status', header: 'Status' }] : []),
    { key: 'dates', header: 'Dates' },
    { key: 'progress', header: 'Progress' },
  ]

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
        description={foldedSummary || undefined}
        footer={`${rows.length} ${rows.length === 1 ? 'cycle' : 'cycles'} in this view`}
      >
        <div className="hidden overflow-x-auto sm:block">
          <ProjectsTable caption="Cycles" columns={columns}>
            {rows.length === 0 ? (
              <ProjectsTableEmpty
                colSpan={columns.length}
                title="No cycles found."
              />
            ) : (
              rows.map((cycle) => (
                <ProjectsTableRow
                  key={cycle.id}
                  href={`/cycles/${encodeURIComponent(cycle.id)}`}
                >
                  <td>
                    <Link
                      href={`/cycles/${encodeURIComponent(cycle.id)}`}
                      className="projects-cell-title focus-visible:outline-info rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                    >
                      {cycle.name}
                    </Link>
                  </td>
                  {!foldProject ? (
                    <td className="text-fg-body text-small">
                      {cycle.projectId
                        ? (projectNames.get(cycle.projectId) ?? cycle.projectId)
                        : '—'}
                    </td>
                  ) : null}
                  {!foldStatus ? (
                    <td>
                      {cycle.status === 'active' ? (
                        <span className="text-fg-muted text-small">
                          {STATUS_LABEL[cycle.status]}
                        </span>
                      ) : (
                        <StatusChip
                          hideNormalOnPhone
                          tone={STATUS_TONE[cycle.status]}
                        >
                          {STATUS_LABEL[cycle.status]}
                        </StatusChip>
                      )}
                    </td>
                  ) : null}
                  <td className="text-fg-body text-small tabular-nums">
                    {formatDate(cycle.startsAt)} → {formatDate(cycle.endsAt)}
                  </td>
                  <td className="text-fg-body text-small tabular-nums">
                    {cycle.progress.completed}/{cycle.progress.total}
                  </td>
                </ProjectsTableRow>
              ))
            )}
          </ProjectsTable>
        </div>
        <div className="sm:hidden">
          {rows.length === 0 ? (
            <p className="text-fg-muted text-small px-4 py-8 text-center">
              No cycles found.
            </p>
          ) : (
            <ul className="m-0 list-none p-0">
              {rows.map((cycle) => {
                const projLabel =
                  !foldProject && cycle.projectId
                    ? (projectNames.get(cycle.projectId) ?? cycle.projectId)
                    : null
                const metaItems = [
                  projLabel,
                  `${formatDate(cycle.startsAt)} → ${formatDate(cycle.endsAt)}`,
                  `${cycle.progress.completed}/${cycle.progress.total}`,
                ].filter((part): part is string => Boolean(part))
                return (
                  <li
                    key={cycle.id}
                    className="ds-mrow"
                    data-meta-ready="true"
                  >
                    <div className="ds-mrow-lead">
                      <Link
                        href={`/cycles/${encodeURIComponent(cycle.id)}`}
                        className="focus-visible:outline-info block truncate rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2"
                      >
                        {cycle.name}
                      </Link>
                    </div>
                    <div className="ds-mrow-meta tabular-nums">
                      {metaItems.map((part, index) => (
                        <span key={index}>{part}</span>
                      ))}
                    </div>
                    {cycle.status !== 'active' ? (
                      <div className="ds-mrow-trailing">
                        <StatusChip tone={STATUS_TONE[cycle.status]}>
                          {STATUS_LABEL[cycle.status]}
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
