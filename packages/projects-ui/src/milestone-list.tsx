import type { MilestoneDetail, Project } from '@876/projects/contracts'
import { Badge } from '@876/ui/badge'
import Link from 'next/link'

import { formatDate } from './format-date'
import {
  avatarTone,
  MobileList,
  MobileListCell,
  MobileListEmpty,
} from './mobile-list'

export type MilestoneListProps = {
  milestones: readonly MilestoneDetail[]
  projects: readonly Project[]
  ownerLabels?: Readonly<Record<string, string>>
  milestonesHref?: string
}

function statusBadge(status: string) {
  if (status === 'completed') return <Badge variant="success">Completed</Badge>
  if (status === 'canceled') return <Badge variant="secondary">Canceled</Badge>
  return <Badge variant="info">Open</Badge>
}

function MilestoneCell({
  milestone,
  projectName,
  milestonesHref,
}: {
  milestone: MilestoneDetail
  projectName: string
  milestonesHref: string
}) {
  return (
    <MobileListCell
      href={`${milestonesHref}/${encodeURIComponent(milestone.id)}`}
      label={`View milestone ${milestone.name}`}
      avatar={milestone.key.slice(0, 2).toUpperCase()}
      avatarClassName={avatarTone(milestone.key)}
      title={milestone.name}
      subtitle={
        <>
          {projectName} · {statusBadge(milestone.status)}
        </>
      }
      meta={milestone.targetDate ? formatDate(milestone.targetDate) : undefined}
    />
  )
}

export function MilestoneList({
  milestones,
  projects,
  ownerLabels = {},
  milestonesHref = '/milestones',
}: MilestoneListProps) {
  const projectNames = new Map(
    projects.map((project) => [project.id, project.name])
  )

  if (milestones.length === 0)
    return (
      <>
        <MobileList>
          <MobileListEmpty>No milestones yet.</MobileListEmpty>
        </MobileList>
        <div className="876-card text-muted-foreground hidden px-5 py-10 text-center text-sm sm:block">
          No milestones yet.
        </div>
      </>
    )

  return (
    <>
      <MobileList>
        {milestones.map((milestone) => (
          <MilestoneCell
            key={milestone.id}
            milestone={milestone}
            projectName={
              projectNames.get(milestone.projectId) ?? milestone.projectId
            }
            milestonesHref={milestonesHref}
          />
        ))}
      </MobileList>
      <div className="876-card hidden overflow-hidden sm:block">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-muted-foreground text-left text-xs">
              <tr>
                <th className="px-4 py-3 font-medium">Milestone</th>
                <th className="px-4 py-3 font-medium">Project</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Owner</th>
                <th className="px-4 py-3 font-medium">Target</th>
              </tr>
            </thead>
            <tbody className="divide-border divide-y">
              {milestones.map((milestone) => (
                <tr key={milestone.id}>
                  <td className="px-4 py-3">
                    <Link
                      href={`${milestonesHref}/${encodeURIComponent(milestone.id)}`}
                      className="font-medium hover:underline"
                    >
                      {milestone.name}
                    </Link>
                    <div className="text-muted-foreground mt-0.5 font-mono text-xs">
                      {milestone.key}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {projectNames.get(milestone.projectId) ??
                      milestone.projectId}
                  </td>
                  <td className="px-4 py-3">{statusBadge(milestone.status)}</td>
                  <td className="px-4 py-3">
                    {milestone.ownerUserId
                      ? (ownerLabels[milestone.ownerUserId] ??
                        milestone.ownerUserId)
                      : 'Unassigned'}
                  </td>
                  <td className="px-4 py-3">
                    {formatDate(milestone.targetDate)}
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
