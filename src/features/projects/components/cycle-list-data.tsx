import Link from 'next/link'
import { ChevronRight } from '@/components/ui/icons'
import { formatDate } from '@/features/projects/format-date'

import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { Badge } from '@/design-system/primitives/badge'
import type { StatusTone } from '@/features/projects/status-tones'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
} from '@/design-system/data/card'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'
import { Empty, EmptyHeader, EmptyTitle } from '@/design-system/data/empty'
import { RecordTableRow } from '@/components/patterns/record-table-row'
import type { CycleStatus } from '@/types/planning'
import { Callout } from '@/design-system/data/callout'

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
        <Callout
          tone="negative"
          role="alert"
          label="Some cycle data could not be loaded"
        >
          {loadError.message}
        </Callout>
      ) : null}
      <Card aria-label="Cycles" className={foldedSummary ? undefined : 'py-2'}>
        {foldedSummary ? (
          <CardHeader>
            <CardDescription>{foldedSummary}</CardDescription>
          </CardHeader>
        ) : null}
        <CardContent className="px-0">
          <div className="hidden md:block">
            <Table data-phone="table">
              <TableCaption className="sr-only">Cycles</TableCaption>
              <TableHeader>
                <TableRow>
                  {columns.map((column) => (
                    <TableHead key={column.key}>{column.header}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={columns.length} className="py-8">
                      <Empty>
                        <EmptyHeader>
                          <EmptyTitle>No cycles found.</EmptyTitle>
                        </EmptyHeader>
                      </Empty>
                    </TableCell>
                  </TableRow>
                ) : (
                  rows.map((cycle) => {
                    const tone = STATUS_TONE[cycle.status]
                    return (
                      <RecordTableRow
                        key={cycle.id}
                        href={`/cycles/${encodeURIComponent(cycle.id)}`}
                      >
                        <TableCell>
                          <Link
                            href={`/cycles/${encodeURIComponent(cycle.id)}`}
                            className="text-fg text-body focus-visible:outline-info block min-w-0 truncate rounded-sm font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                          >
                            {cycle.name}
                          </Link>
                        </TableCell>
                        {!foldProject ? (
                          <TableCell className="text-fg-body text-small">
                            {cycle.projectId
                              ? (projectNames.get(cycle.projectId) ??
                                cycle.projectId)
                              : '—'}
                          </TableCell>
                        ) : null}
                        {!foldStatus ? (
                          <TableCell>
                            {cycle.status === 'active' ? (
                              <span className="text-fg-muted text-small">
                                {STATUS_LABEL[cycle.status]}
                              </span>
                            ) : (
                              <Badge
                                className={
                                  tone === 'positive'
                                    ? 'max-md:hidden'
                                    : undefined
                                }
                                tone={tone}
                              >
                                {STATUS_LABEL[cycle.status]}
                              </Badge>
                            )}
                          </TableCell>
                        ) : null}
                        <TableCell className="text-fg-body text-small tabular-nums">
                          {formatDate(cycle.startsAt)} →{' '}
                          {formatDate(cycle.endsAt)}
                        </TableCell>
                        <TableCell className="text-fg-body text-small tabular-nums">
                          {cycle.progress.completed}/{cycle.progress.total}
                        </TableCell>
                      </RecordTableRow>
                    )
                  })
                )}
              </TableBody>
            </Table>
          </div>
          <div className="md:hidden">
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
                          <Badge tone={STATUS_TONE[cycle.status]}>
                            {STATUS_LABEL[cycle.status]}
                          </Badge>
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
        </CardContent>
        <CardFooter className="text-fg-muted text-caption pb-2">
          {`${rows.length} ${rows.length === 1 ? 'cycle' : 'cycles'} in this view`}
        </CardFooter>
      </Card>
    </div>
  )
}
