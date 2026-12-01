import {
  resolveActivityAgentIcon,
  type ActivityAgentIdentity,
} from '@/features/projects/activity-agent'
import { loadActivityAgentMap } from '@/features/projects/load-activity-agents'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { projects } from '@/lib/clients/projects'
import { ProjectActivityUnionView } from '@/features/projects/activity/project-activity-union-view'

import { mapActivityItem } from '../mappers.js'
import { ActivityFeed } from './activity-feed.js'
import type { UiActivityItem } from '@/types/collaboration'
import { Callout } from '@/design-system/data/callout'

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
      <Callout
        tone="negative"
        role="alert"
        label="Activity could not be loaded"
      >
        Tenant could not be resolved.
      </Callout>
    )
  if (unionResult.error?.code === 'projects/project-not-found')
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Activity could not be loaded"
      >
        Project not found.
      </Callout>
    )
  if (unionResult.error || !unionResult.data)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Activity could not be loaded"
      >
        {unionResult.error?.message ?? 'Activity could not be loaded.'}
      </Callout>
    )

  const agentActors = await loadActivityAgentMap(
    orgId,
    unionResult.data.items
      .filter((item) => item.actorKind === 'agent')
      .map((item) =>
        typeof item.metadata?.executionId === 'string'
          ? item.metadata.executionId
          : item.actorId
      )
  )

  return (
    <ProjectActivityUnionView
      projectId={unionResult.data.projectId}
      items={unionResult.data.items}
      nextCursor={unionResult.data.nextCursor}
      hasMore={unionResult.data.hasMore}
      userLabels={membersResult.labels}
      agentActors={agentActors}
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
      (feed.result.data?.items ?? []).map((rawItem) => ({
        rawItem,
        item: mapActivityItem(rawItem, membersResult.labels),
        projectKey: feed.project.key,
      }))
    )
    .sort((a, b) => b.item.createdAt - a.item.createdAt)
    .slice(0, 50)

  const executionActors = await loadActivityAgentMap(
    orgId,
    merged.map(({ rawItem }) => {
      const actor = rawItem.actor as Record<string, unknown> | null | undefined
      if (actor?.kind !== 'agent') return null
      return typeof actor.executionId === 'string' ? actor.executionId : null
    })
  )
  const agentActors: Record<string, ActivityAgentIdentity> = {}
  for (const { rawItem, item } of merged) {
    const actor = rawItem.actor as Record<string, unknown> | null | undefined
    if (actor?.kind !== 'agent') continue
    const execId =
      typeof actor.executionId === 'string' ? actor.executionId : null
    const loaded = execId ? executionActors[execId] : undefined
    if (loaded) {
      agentActors[item.id] = loaded
    } else {
      const label =
        typeof actor.label === 'string' && actor.label.trim().length > 0
          ? actor.label.trim()
          : 'AI agent'
      const icon = resolveActivityAgentIcon({ label, metadata: actor })
      agentActors[item.id] = {
        label,
        iconKey: icon.iconKey,
        iconName: icon.iconName,
      }
    }
  }

  const items: UiActivityItem[] = merged.map(({ item }) => item)
  return (
    <ActivityFeed
      items={items}
      agentActors={agentActors}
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
