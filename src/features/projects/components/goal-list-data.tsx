import { DataTablePagination } from '@/design-system/data/data-table-pagination'
import { recordDisplayName } from '@/lib/records/display-name'
import { personLabel } from '@/lib/people/display'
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
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
} from '@/design-system/data/card'
import { Callout } from '@/design-system/data/callout'
import { GoalListTable, type GoalListRow } from './goal-list-table'

function goalLabel(status: string): string {
  return status.charAt(0).toUpperCase() + status.slice(1)
}

export async function GoalListData({
  project,
  filterStatus,
  after,
  teamId,
  ownerUserId,
  preference,
}: {
  project?: string
  filterStatus: GoalFilterStatus
  after?: string
  teamId?: string
  ownerUserId?: string
  preference?: ViewPreference
}) {
  const { orgId } = await requireProjectsContext()
  const [projectList, members, teamList] = await Promise.all([
    projects.projects.list(orgId, { limit: 100 }),
    loadMemberLabels(orgId),
    Promise.resolve().then(() => projects.teams.list(orgId)).catch(() => null),
  ])

  const status = goalQueryStatus(filterStatus)
  const ownership = { ...(teamId ? { teamId } : {}), ...(ownerUserId ? { ownerUserId } : {}) }
  const goals = await projects.goals.listAll(orgId, {
    status,
    ...ownership,
    ...(project ? { projectId: project } : {}),
    limit: 25,
    ...(after ? { after } : {}),
  })

  const loadError = goals.error ?? projectList.error ?? members.error
  const rows = goals.data?.data ?? []
  const pageQuery = new URLSearchParams({ status: filterStatus })
  if (project) pageQuery.set('project', project)
  if (teamId) pageQuery.set('teamId', teamId)
  if (ownerUserId) pageQuery.set('ownerUserId', ownerUserId)
  const firstHref = `/goals?${pageQuery}`
  const lastRow = rows.at(-1)
  const nextHref = goals.data?.has_more && lastRow
    ? `${firstHref}&after=${encodeURIComponent(lastRow.id)}`
    : null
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
      ? recordDisplayName(projectNames.get(rows[0].projectId), 'Project unavailable', rows[0].projectId)
      : null,
    foldStatus && rows[0] ? `All ${goalLabel(rows[0].status)}` : null,
  ]
    .filter(Boolean)
    .join(' · ')

  const teams = teamList?.data?.data ?? []
  const teamNames = new Map(teams.map((team) => [team.id, team.name]))
  const tableRows: GoalListRow[] = rows.map((goal) => ({
    id: goal.id,
    key: goal.key,
    name: goal.name,
    summary: goal.summary ?? null,
    href: `/goals/${encodeURIComponent(goal.id)}`,
    projectName: recordDisplayName(projectNames.get(goal.projectId), 'Project unavailable', goal.projectId),
    status: goal.status,
    team: goal.teamId ? teamNames.get(goal.teamId) ?? 'Team assigned' : null,
    owner: goal.ownerUserId
      ? personLabel(members.labels, goal.ownerUserId, 'Unassigned')
      : null,
    targetDateLabel: goal.targetDate ? formatDate(goal.targetDate) : null,
  }))

  return (
    <div className="flex flex-col gap-3">
      <GoalFilterBar
        projects={projectList.data?.data ?? []}
        project={project}
        status={filterStatus}
        teamId={teamId}
        ownerUserId={ownerUserId}
        teams={teams}
        owners={members.labels}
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
          <GoalListTable
            rows={tableRows}
            foldProject={foldProject}
            foldStatus={foldStatus}
            hasTarget={hasTarget}
          />
        </CardContent>
        <CardFooter className="text-fg-muted text-caption pb-2">
          {`${rows.length} goals in this view`}
        </CardFooter>
      </Card>
      {after || nextHref ? (
        <DataTablePagination
          previousHref={after ? firstHref : null}
          previousLabel="First page"
          nextHref={nextHref}
          nextLabel="Next page"
        />
      ) : null}
    </div>
  )
}
