import Link from 'next/link'
import type { GoalDetail } from '@876/projects/contracts'
import { ChevronRight } from '@/components/ui/icons'
import { formatDate } from '@/features/projects/format-date'

import { loadMemberLabels } from '@/features/projects/member-labels'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import type { ViewPreference } from '@/lib/personalization/views'
import { GoalFilterBar } from './goal-filter-bar'
import {
  goalQueryStatus,
  type GoalFilterStatus,
} from '@/features/projects/goal-filters'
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
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/design-system/data/empty'
import { RecordTableRow } from '@/components/patterns/record-table-row'
import { Callout } from '@/design-system/data/callout'
import { buttonVariants } from '@/design-system/primitives/button'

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
  filterStatus,
  preference,
}: {
  project?: string
  filterStatus: GoalFilterStatus
  preference?: ViewPreference
}) {
  const { orgId } = await requireProjectsContext()
  const [projectList, members] = await Promise.all([
    projects.projects.list(orgId, { limit: 100 }),
    loadMemberLabels(orgId),
  ])

  const status = goalQueryStatus(filterStatus)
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
        project={project}
        status={filterStatus}
        preference={preference}
      />
      {loadError ? (
        <Callout
          tone="negative"
          role="alert"
          label="Some goal data could not be loaded"
        >
          {loadError.message}
        </Callout>
      ) : null}
      <Card aria-label="Goals" className={foldedSummary ? undefined : 'py-2'}>
        {foldedSummary ? (
          <CardHeader>
            <CardDescription>{foldedSummary}</CardDescription>
          </CardHeader>
        ) : null}
        <CardContent className="px-0">
          <div className="hidden md:block">
            <Table data-phone="table">
              <TableCaption className="sr-only">Goals</TableCaption>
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
                          <EmptyTitle>No goals in this view</EmptyTitle>
                          <EmptyDescription>
                            Goals group issues into a shippable scope with a
                            target date.
                          </EmptyDescription>
                        </EmptyHeader>
                        <EmptyContent>
                          <Link
                            href={'/goals/new'}
                            className={buttonVariants({
                              variant: 'ghost',
                              size: 'sm',
                            })}
                          >
                            New goal
                          </Link>
                        </EmptyContent>
                      </Empty>
                    </TableCell>
                  </TableRow>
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
              </TableBody>
            </Table>
          </div>
          <div className="md:hidden">
            {rows.length === 0 ? (
              <div className="flex flex-col items-center gap-1.5 px-4 py-10 text-center">
                <p className="text-fg text-small font-medium">
                  No goals in this view
                </p>
                <div className="mt-2.5">
                  <Link
                    href={'/goals/new'}
                    className={buttonVariants({ variant: 'ghost', size: 'sm' })}
                  >
                    New goal
                  </Link>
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
                          <Badge tone={goalTone(goal.status)}>
                            {goalLabel(goal.status)}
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
          {`${rows.length} goals in this view`}
        </CardFooter>
      </Card>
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
  const tone = goalTone(goal.status)
  return (
    <RecordTableRow href={href}>
      <TableCell className="whitespace-normal">
        <Link
          href={href}
          className="text-fg text-body focus-visible:outline-info block min-w-0 truncate rounded-sm font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {goal.name}
        </Link>
        {goal.summary ? (
          <div className="ds-cell-meta line-clamp-1">{goal.summary}</div>
        ) : (
          <div className="ds-cell-meta font-mono">{goal.key}</div>
        )}
      </TableCell>
      {showProject ? (
        <TableCell className="text-fg-body text-small max-w-44 truncate">
          {projectName}
        </TableCell>
      ) : null}
      {showStatus ? (
        <TableCell>
          {goal.status === 'open' ? (
            <span className="text-fg-muted text-small">
              {goalLabel(goal.status)}
            </span>
          ) : (
            <Badge
              className={tone === 'positive' ? 'max-md:hidden' : undefined}
              tone={tone}
            >
              {goalLabel(goal.status)}
            </Badge>
          )}
        </TableCell>
      ) : null}
      <TableCell>
        {owner ? (
          <span className="text-fg-body text-small">{owner}</span>
        ) : (
          <span className="text-fg-muted text-small">Unassigned</span>
        )}
      </TableCell>
      {showTarget ? (
        <TableCell className="text-fg-body text-small tabular-nums">
          {goal.targetDate ? (
            formatDate(goal.targetDate)
          ) : (
            <span className="text-fg-muted">—</span>
          )}
        </TableCell>
      ) : null}
    </RecordTableRow>
  )
}
