import { ActivityHistory } from '@/features/activity/activity-history'
import type { ActivityParams } from '@/features/activity/activity-params'
import {
  fromFeedItem,
  fromProjectItem,
} from '@/features/activity/activity-sources'
import { toActivityEntries } from '@/features/activity/to-activity-entry'
import { loadActivityAgentMap } from '@/features/projects/load-activity-agents'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { projects } from '@/lib/clients/projects'

const PAGE_LIMIT = 30

export async function ProjectActivityData({
  orgId,
  projectId,
  params,
}: {
  orgId: string
  projectId: string
  params: ActivityParams
}) {
  const [result, members] = await Promise.all([
    projects.projects.activityUnion(orgId, projectId, {
      limit: PAGE_LIMIT,
      kind: params.kind,
      actor: params.actor,
      cursor: params.cursor,
    }),
    loadMemberLabels(orgId),
  ])
  const items = result.data?.items ?? []
  const agents = await loadActivityAgentMap(
    orgId,
    items
      .filter((item) => item.actorKind === 'agent')
      .map((item) =>
        typeof item.metadata.executionId === 'string'
          ? item.metadata.executionId
          : item.actorId
      )
  )

  return (
    <ActivityHistory
      href={`/projects/${encodeURIComponent(projectId)}/activity`}
      params={params}
      entries={toActivityEntries(items.map(fromProjectItem), {
        people: members.labels,
        agents,
      })}
      nextCursor={result.data?.nextCursor ?? null}
      people={members.memberOptions}
      error={result.error?.message}
    />
  )
}

export async function GlobalActivityData({
  orgId,
  params,
}: {
  orgId: string
  params: ActivityParams
}) {
  const [result, members] = await Promise.all([
    projects.activity.listWorkspaceActivity(orgId, {
      limit: PAGE_LIMIT,
      kind: params.kind,
      actor: params.actor,
      cursor: params.cursor,
    }),
    loadMemberLabels(orgId),
  ])
  const items = result.data?.items ?? []
  const agents = await loadActivityAgentMap(
    orgId,
    items.map((item) => item.actor?.executionId)
  )

  return (
    <ActivityHistory
      href="/activity"
      params={params}
      entries={toActivityEntries(items.map(fromFeedItem), {
        people: members.labels,
        agents,
      })}
      nextCursor={result.data?.nextCursor ?? null}
      people={members.memberOptions}
      error={result.error?.message}
    />
  )
}
