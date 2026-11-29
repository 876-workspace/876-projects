import type { ProjectOverview } from '@876/projects/contracts'
import {
  resolveActivityAgentIcon,
  type ActivityAgentIdentity,
} from '@/features/projects/activity-agent'
import { ActivityAgentMark } from '@/features/projects/components/activity-agent-mark'

import {
  formatAge,
  activityActorLabel,
  describeActivity,
} from './overview-model.js'

/** Recent activity as an ordered list; actors are named by kind, not colour. */
export function ActivityList({
  events,
  memberLabels,
  agentActors = {},
  now,
}: {
  events: ProjectOverview['recentActivity']
  memberLabels: Readonly<Record<string, string>>
  agentActors?: Readonly<Record<string, ActivityAgentIdentity>>
  now: number
}) {
  return (
    <section aria-label="Recent activity" className="flex flex-col gap-2">
      <h2 className="text-fg text-small font-semibold">Recent activity</h2>
      {events.length === 0 ? (
        <p className="text-fg-muted text-small">No recent activity.</p>
      ) : (
        <ol className="flex flex-col gap-2">
          {events.map((event) => {
            const actor = activityActorLabel(
              event.actorType,
              event.actorId,
              memberLabels
            )
            const agentActor =
              actor.kind === 'Agent' && event.actorId
                ? agentActors[event.actorId]
                : undefined
            const agentMark =
              actor.kind === 'Agent'
                ? resolveActivityAgentIcon({
                    actor: agentActor,
                    label: agentActor?.label ?? actor.name,
                  })
                : null
            return (
              <li key={event.id} className="text-small">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  {agentMark ? (
                    <ActivityAgentMark
                      iconKey={agentMark.iconKey}
                      name={agentMark.iconName}
                    />
                  ) : null}
                  <span>
                    {agentActor?.label ?? actor.name}
                    <span className="text-fg-muted text-caption font-normal">
                      {' '}
                      ({actor.kind})
                    </span>
                  </span>
                </span>{' '}
                {describeActivity(event.eventType)}
                <time
                  dateTime={new Date(event.createdAt * 1000).toISOString()}
                  className="text-fg-muted text-caption block"
                >
                  {formatAge(event.createdAt, now)}
                </time>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
