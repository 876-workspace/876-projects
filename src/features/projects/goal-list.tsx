import { recordDisplayName } from '@/lib/records/display-name'
import { personLabel } from '@/lib/people/display'
import type { GoalDetail, Project } from '@876/projects/contracts'
import Link from 'next/link'

import { Badge } from '@/design-system/primitives/badge'
import { formatDate } from './format-date.js'
import {
  avatarTone,
  MobileList,
  MobileListCell,
  MobileListEmpty,
} from './mobile-list.js'

export type GoalListProps = {
  goals: readonly GoalDetail[]
  projects: readonly Project[]
  ownerLabels?: Readonly<Record<string, string>>
  goalsHref?: string
}

function statusBadge(status: string) {
  if (status === 'completed') return <Badge tone="positive">Completed</Badge>
  if (status === 'canceled') return <Badge tone="neutral">Canceled</Badge>
  return <Badge tone="info">Open</Badge>
}

function GoalCell({
  goal,
  projectName,
  goalsHref,
}: {
  goal: GoalDetail
  projectName: string
  goalsHref: string
}) {
  return (
    <MobileListCell
      href={`${goalsHref}/${encodeURIComponent(goal.id)}`}
      label={`View goal ${goal.name}`}
      avatar={goal.key.slice(0, 2).toUpperCase()}
      avatarClassName={avatarTone(goal.key)}
      title={goal.name}
      subtitle={
        <>
          {projectName} · {statusBadge(goal.status)}
          {goal.summary ? <> · {goal.summary}</> : null}
        </>
      }
      meta={goal.targetDate ? formatDate(goal.targetDate) : undefined}
    />
  )
}

export function GoalList({
  goals,
  projects,
  ownerLabels = {},
  goalsHref = '/goals',
}: GoalListProps) {
  const projectNames = new Map(
    projects.map((project) => [project.id, project.name])
  )

  if (goals.length === 0)
    return (
      <>
        <MobileList>
          <MobileListEmpty>No goals yet.</MobileListEmpty>
        </MobileList>
        <div className="ds-card text-fg-muted hidden px-5 py-10 text-center text-sm sm:block">
          No goals yet.
        </div>
      </>
    )

  return (
    <>
      <MobileList>
        {goals.map((goal) => (
          <GoalCell
            key={goal.id}
            goal={goal}
            projectName={
              recordDisplayName(projectNames.get(goal.projectId), 'Project unavailable', goal.projectId)
            }
            goalsHref={goalsHref}
          />
        ))}
      </MobileList>
      <div className="ds-card hidden overflow-hidden sm:block">
        <div className="ds-table-wrap">
          <table className="ds-table">
            <thead>
              <tr>
                <th>Goal</th>
                <th>Project</th>
                <th>Status</th>
                <th>Owner</th>
                <th>Target</th>
              </tr>
            </thead>
            <tbody>
              {goals.map((goal) => (
                <tr key={goal.id}>
                  <td>
                    <Link
                      href={`${goalsHref}/${encodeURIComponent(goal.id)}`}
                      className="text-fg font-medium hover:underline"
                    >
                      {goal.name}
                    </Link>
                    {goal.summary ? (
                      <div className="text-fg-muted mt-0.5 line-clamp-1 text-xs">
                        {goal.summary}
                      </div>
                    ) : null}
                    <div className="text-fg-muted mt-0.5 font-mono text-xs">
                      {goal.key}
                    </div>
                  </td>
                  <td className="text-fg-body">
                    {recordDisplayName(projectNames.get(goal.projectId), 'Project unavailable', goal.projectId)}
                  </td>
                  <td>
                    {goal.status === 'open' ? (
                      <span className="text-fg-muted text-small">Open</span>
                    ) : (
                      statusBadge(goal.status)
                    )}
                  </td>
                  <td className="text-fg-body">
                    {goal.ownerUserId
                      ? personLabel(ownerLabels, goal.ownerUserId, 'Unassigned')
                      : 'Unassigned'}
                  </td>
                  <td className="text-fg-muted tabular-nums">
                    {formatDate(goal.targetDate)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}
