import { recordDisplayName } from '@/lib/records/display-name'
import { formatDate } from '@/features/projects/format-date'

import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
} from '@/design-system/data/card'
import type { CycleStatus } from '@/types/planning'
import { Callout } from '@/design-system/data/callout'
import { CycleList } from './cycle-list'
import { CycleListTable, type CycleListRow } from './cycle-list-table'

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
      ? recordDisplayName(
          projectNames.get(rows[0].projectId),
          'Project unavailable',
          rows[0].projectId
        )
      : null,
    foldStatus && rows[0] ? `All ${STATUS_LABEL[rows[0].status]}` : null,
  ]
    .filter(Boolean)
    .join(' · ')

  const tableRows: CycleListRow[] = rows.map((cycle) => ({
    id: cycle.id,
    name: cycle.name,
    href: `/cycles/${encodeURIComponent(cycle.id)}`,
    projectName: cycle.projectId
      ? recordDisplayName(
          projectNames.get(cycle.projectId),
          'Project unavailable',
          cycle.projectId
        )
      : null,
    status: cycle.status,
    dateRange: `${formatDate(cycle.startsAt)} → ${formatDate(cycle.endsAt)}`,
    progressLabel: `${cycle.progress.completed}/${cycle.progress.total}`,
  }))

  return (
    <div className="flex flex-col gap-3">
      {loadError ? (
        <Callout
          tone="negative"
          role="alert"
          label="Some cycle data could not be loaded"
        >
          {loadError.message}
        </Callout>
      ) : null}
      <CycleList
        rows={tableRows}
        resetKey={`${project ?? ''}:${status ?? ''}`}
        desktop={
          <Card
            aria-label="Cycles"
            className={foldedSummary ? undefined : 'py-2'}
          >
            {foldedSummary ? (
              <CardHeader>
                <CardDescription>{foldedSummary}</CardDescription>
              </CardHeader>
            ) : null}
            <CardContent className="px-0">
              <CycleListTable
                rows={tableRows}
                foldProject={foldProject}
                foldStatus={foldStatus}
              />
            </CardContent>
            <CardFooter className="text-fg-muted text-caption pb-2">
              {`${rows.length} ${rows.length === 1 ? 'cycle' : 'cycles'} in this view`}
            </CardFooter>
          </Card>
        }
      />
    </div>
  )
}
