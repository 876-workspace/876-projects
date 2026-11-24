import type { GoalDetail, Project } from '@876/projects/contracts'
import { Badge } from '@/components/ui/components/badge'
import Link from 'next/link'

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
  if (status === 'completed') return <Badge variant="success">Completed</Badge>
  if (status === 'canceled') return <Badge variant="secondary">Canceled</Badge>
  return <Badge variant="info">Open</Badge>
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
        <div className="876-card text-muted-foreground hidden px-5 py-10 text-center text-sm sm:block">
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
              projectNames.get(goal.projectId) ?? goal.projectId
            }
            goalsHref={goalsHref}
          />
        ))}
      </MobileList>
      <div className="876-card hidden overflow-hidden sm:block">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-muted-foreground text-left text-xs">
              <tr>
                <th className="px-4 py-3 font-medium">Goal</th>
                <th className="px-4 py-3 font-medium">Project</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Owner</th>
                <th className="px-4 py-3 font-medium">Target</th>
              </tr>
            </thead>
            <tbody className="divide-border divide-y">
              {goals.map((goal) => (
                <tr key={goal.id}>
                  <td className="px-4 py-3">
                    <Link
                      href={`${goalsHref}/${encodeURIComponent(goal.id)}`}
                      className="font-medium hover:underline"
                    >
                      {goal.name}
                    </Link>
                    {goal.summary ? (
                      <div className="text-muted-foreground mt-0.5 line-clamp-1 text-xs">
                        {goal.summary}
                      </div>
                    ) : null}
                    <div className="text-muted-foreground mt-0.5 font-mono text-xs">
                      {goal.key}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {projectNames.get(goal.projectId) ??
                      goal.projectId}
                  </td>
                  <td className="px-4 py-3">{statusBadge(goal.status)}</td>
                  <td className="px-4 py-3">
                    {goal.ownerUserId
                      ? (ownerLabels[goal.ownerUserId] ??
                        goal.ownerUserId)
                      : 'Unassigned'}
                  </td>
                  <td className="px-4 py-3">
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
