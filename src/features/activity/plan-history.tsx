import { loadActivityAgentMap } from '@/features/projects/load-activity-agents'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { projects } from '@/lib/clients/projects'

import { ActivityHistory } from './activity-history'
import type { ActivityParams } from './activity-params'
import { fromProjectItem } from './activity-sources'
import { toActivityEntries } from './to-activity-entry'

/** One Plan's history, read from its Project's feed. */
export async function PlanHistory({
  orgId,
  projectId,
  planId,
  params,
}: {
  orgId: string
  projectId: string
  planId: string
  params: ActivityParams
}) {
  const [result, members] = await Promise.all([
    projects.projects.activityUnion(orgId, projectId, {
      entityType: 'plan',
      entityId: planId,
      limit: 30,
      kind: params.kind,
      actor: params.actor,
      cursor: params.cursor,
    }),
    loadMemberLabels(orgId),
  ])
  const items = result.data?.items ?? []
  const agents = await loadActivityAgentMap(
    orgId,
    items.map((item) => (item.actorKind === 'agent' ? item.actorId : undefined))
  )

  return (
    <section aria-label="Activity" className="flex flex-col gap-3">
      <h2 className="text-fg text-small font-semibold">Activity</h2>
      <ActivityHistory
        href={`/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(planId)}`}
        params={params}
        entries={toActivityEntries(
          // The page is the Plan, so its entries do not name it again.
          items.map((item) => ({
            ...fromProjectItem(item),
            record: undefined,
          })),
          { people: members.labels, agents }
        )}
        nextCursor={result.data?.nextCursor ?? null}
        people={members.memberOptions}
        error={result.error?.message}
      />
    </section>
  )
}
