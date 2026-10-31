import type { ProjectOverview } from '@876/projects/contracts'

import {
  formatAge,
  activityActorLabel,
  describeActivity,
} from './overview-model.js'

/** Recent activity as an ordered list; actors are named by kind, not colour. */
export function ActivityList({
  events,
  memberLabels,
  now,
}: {
  events: ProjectOverview['recentActivity']
  memberLabels: Readonly<Record<string, string>>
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
            return (
              <li key={event.id} className="text-small">
                <span className="font-medium">
                  {actor.name}
                  <span className="text-fg-muted text-caption font-normal">
                    {' '}
                    ({actor.kind})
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
