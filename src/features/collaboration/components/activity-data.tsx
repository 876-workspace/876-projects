import { loadMemberLabels } from '@/features/projects/member-labels'
import { projects } from '@/lib/clients/projects'
import { ProjectActivityUnionView } from '@/features/projects/activity/project-activity-union-view'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { mapActivityItem } from '../mappers.js'
import { ActivityFeed } from './activity-feed.js'
import type { UiActivityItem } from '@/types/collaboration'

const PAGE_LIMIT = 25

export async function ProjectActivityData({
  orgId,
  projectId,
  cursor,
}: {
  orgId: string
  projectId: string
  cursor?: string
}) {
  const [unionResult, membersResult] = await Promise.all([
    projects.projects.activityUnion(orgId, projectId, {
      limit: PAGE_LIMIT,
      ...(cursor ? { cursor } : {}),
    }),
    loadMemberLabels(orgId),
  ])
  if (unionResult.error?.code === 'projects/tenant-not-found')
    return (
      <ProjectsNotice
        title="Activity could not be loaded"
        description="Tenant could not be resolved."
      />
    )
  if (unionResult.error?.code === 'projects/project-not-found')
    return (
      <ProjectsNotice
        title="Activity could not be loaded"
        description="Project not found."
      />
    )
  if (unionResult.error || !unionResult.data)
    return (
      <ProjectsNotice
        title="Activity could not be loaded"
        description={
          unionResult.error?.message ?? 'Activity could not be loaded.'
        }
      />
    )

  return (
    <ProjectActivityUnionView
      projectId={unionResult.data.projectId}
      items={unionResult.data.items}
      nextCursor={unionResult.data.nextCursor}
      hasMore={unionResult.data.hasMore}
      userLabels={membersResult.labels}
    />
  )
}

export async function GlobalActivityData({
  orgId,
  projects: projectIds,
}: {
  orgId: string
  projects: readonly { id: string; key: string }[]
}) {
  const [membersResult, ...feeds] = await Promise.all([
    loadMemberLabels(orgId),
    ...projectIds.map((project) =>
      projects.activity
        .listProjectActivity(orgId, project.id, { limit: 10 })
        .then((result) => ({ project, result }))
    ),
  ])
  const merged = feeds
    .filter((feed) => feed.result.error === null && feed.result.data !== null)
    .flatMap((feed) =>
      (feed.result.data?.items ?? []).map((item) => ({
        item: mapActivityItem(item, membersResult.labels),
        projectKey: feed.project.key,
      }))
    )
    .sort((a, b) => b.item.createdAt - a.item.createdAt)
    .slice(0, 50)

  const items: UiActivityItem[] = merged.map(({ item }) => item)
  return (
    <ActivityFeed
      items={items}
      hrefBases={{
        project: '/projects',
        goal: '/goals',
        'work-item': '/issues',
        timesheet: '/time',
        'automation-run': '/settings/automation',
        discussion: '/projects',
      }}
      nextHref={null}
    />
  )
}
