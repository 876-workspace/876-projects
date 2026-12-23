import Link from 'next/link'
import type { Execution, DeliveryEvent } from '@876/projects/contracts'
import {
  executionToActivityAgent,
  resolveActivityAgentIcon,
} from '@/features/projects/activity-agent'
import { ActivityAgentMark } from '@/features/projects/components/activity-agent-mark'
import { resolveExecutionAttribution } from '../lib/execution-attribution.js'

function subjectHref(event: DeliveryEvent) {
  if (event.subjectType === 'execution')
    return `/runs/executions/${event.subjectId}`
  if (event.subjectType === 'report') return `/reports/runs/${event.subjectId}`
  if (event.subjectType === 'run') return `/runs/${event.runId}`
  if (
    event.subjectType === 'delegation-token' ||
    event.subjectType === 'work-handoff'
  )
    return `/runs/${event.runId}?section=executions#executions`
  const sections = {
    step: 'steps',
    task: 'tasks',
    brief: 'briefs',
    decision: 'decisions',
    verification: 'verification',
    'development-link': 'development',
  } as const
  const section = sections[event.subjectType]
  return `/runs/${event.runId}?section=${section}#${section}`
}

export function ActivityTimeline({
  events,
  executions,
}: {
  events: readonly DeliveryEvent[]
  executions: readonly Execution[]
}) {
  const workers = new Map(
    executions.map((execution) => [execution.id, execution])
  )
  if (!events.length)
    return <p className="text-fg-muted text-small">No run activity recorded.</p>
  return (
    <ol className="flex flex-col gap-4">
      {events.map((event) => {
        const worker = event.actorExecutionId
          ? workers.get(event.actorExecutionId)
          : undefined
        const workerAgent = worker ? executionToActivityAgent(worker) : null
        const isAgentActor =
          Boolean(worker) ||
          Boolean(event.actorExecutionId) ||
          event.actorType === 'execution'
        const actor = worker
          ? resolveExecutionAttribution(worker).model.name
          : event.actorType === 'user'
            ? event.actorUserId
              ? `User ${event.actorUserId}`
              : 'User'
            : event.actorType === 'execution'
              ? 'Agent execution'
              : 'System'
        const agentMark = isAgentActor
          ? resolveActivityAgentIcon({
              actor: workerAgent,
              label: actor,
              metadata:
                event.metadata && typeof event.metadata === 'object'
                  ? (event.metadata as Record<string, unknown>)
                  : null,
            })
          : null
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
          <li key={event.id} className="border-line text-small border-l-2 pl-3">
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
            <p className="text-fg-muted mt-1 flex flex-wrap items-center gap-1.5">
              {agentMark ? (
                <ActivityAgentMark
                  iconKey={agentMark.iconKey}
                  name={agentMark.iconName}
                />
              ) : null}
              {event.actorExecutionId ? (
                <Link
                  href={`/runs/executions/${event.actorExecutionId}`}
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
