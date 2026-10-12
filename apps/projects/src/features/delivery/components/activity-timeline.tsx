import Link from 'next/link'
import type { AgentExecution, DeliveryEvent } from '@876/projects/contracts'
import { resolveExecutionAttribution } from '../lib/execution-attribution'

function subjectHref(event: DeliveryEvent) {
  if (event.subjectType === 'execution')
    return `/delivery/executions/${event.subjectId}`
  if (event.subjectType === 'report')
    return `/reports/delivery/${event.subjectId}`
  if (event.subjectType === 'run') return `/delivery/runs/${event.runId}`
  if (event.subjectType === 'delegation-token')
    return `/delivery/runs/${event.runId}?section=executions#executions`
  const sections = {
    step: 'steps',
    task: 'tasks',
    brief: 'briefs',
    decision: 'decisions',
    verification: 'verification',
    'development-link': 'development',
  } as const
  const section = sections[event.subjectType]
  return `/delivery/runs/${event.runId}?section=${section}#${section}`
}

export function ActivityTimeline({
  events,
  executions,
}: {
  events: readonly DeliveryEvent[]
  executions: readonly AgentExecution[]
}) {
  const workers = new Map(
    executions.map((execution) => [execution.id, execution])
  )
  if (!events.length)
    return (
      <p className="text-fg-muted text-[12.5px]">
        No delivery activity recorded.
      </p>
    )
  return (
    <ol className="flex flex-col gap-4">
      {events.map((event) => {
        const worker = event.actorExecutionId
          ? workers.get(event.actorExecutionId)
          : undefined
        const actor = worker
          ? resolveExecutionAttribution(worker).model.name
          : event.actorType === 'user'
            ? event.actorUserId
              ? `User ${event.actorUserId}`
              : 'User'
            : event.actorType === 'execution'
              ? 'Agent execution'
              : 'System'
        const description = event.eventType
          .replace('.', ' ')
          .replaceAll('-', ' ')
        const from =
          typeof event.metadata?.fromStatus === 'string'
            ? event.metadata.fromStatus
            : null
        const to =
          typeof event.metadata?.toStatus === 'string'
            ? event.metadata.toStatus
            : null
        const linkClass =
          'focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'
        return (
          <li
            key={event.id}
            className="border-line border-l-2 pl-3 text-[12.5px]"
          >
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              <Link
                href={subjectHref(event)}
                className={`${linkClass} capitalize`}
              >
                {description}
              </Link>
              <time
                className="text-fg-muted"
                dateTime={new Date(event.occurredAt * 1000).toISOString()}
              >
                {new Date(event.occurredAt * 1000).toLocaleString('en-US', {
                  timeZone: 'UTC',
                })}{' '}
                UTC
              </time>
            </div>
            <p className="text-fg-muted mt-1">
              {event.actorExecutionId ? (
                <Link
                  href={`/delivery/executions/${event.actorExecutionId}`}
                  className={linkClass}
                >
                  {actor}
                </Link>
              ) : (
                actor
              )}
              {from && to ? ` · ${from} → ${to}` : null}
            </p>
          </li>
        )
      })}
    </ol>
  )
}
