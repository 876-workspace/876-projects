import type { IssueEvent } from '@876/projects/contracts'
import { formatDateTime } from '@876/projects-ui/format-date'

import { ProjectsCard } from '@/design-system/primitives/projects-card'
import {
  ProjectsSection,
  ProjectsSectionHeader,
} from '@/design-system/primitives/projects-section-header'

function formatEventType(type: string): string {
  return type
    .replaceAll('_', ' ')
    .replaceAll('-', ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
}

/**
 * Projects-native issue activity timeline. Replaces the shared
 * IssueActivityPanel.
 */
export function IssueActivityTimeline({
  events,
  userLabels = {},
}: {
  events: readonly IssueEvent[]
  userLabels?: Readonly<Record<string, string>>
}) {
  return (
    <ProjectsSection aria-label="Activity" className="min-w-0">
      <ProjectsSectionHeader title="Activity" />
      <ProjectsCard>
        {events.length ? (
          <ol aria-label="Activity timeline" className="border-line border-l">
            {events.map((event) => (
              <li
                key={event.id}
                className="relative grid gap-1 pb-5 pl-5 last:pb-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
              >
                <span className="bg-fg-subtle absolute top-1.5 -left-[3px] size-1.5 rounded-full" />
                <p className="text-fg min-w-0 text-[12.5px]">
                  <span className="font-medium">
                    {event.actorType === 'agent'
                      ? `${event.actorId ?? 'Agent'} (AI)`
                      : event.actorType === 'system'
                        ? (event.actorId ?? 'System')
                        : event.actorUserId
                          ? (userLabels[event.actorUserId] ?? event.actorUserId)
                          : 'System'}
                  </span>{' '}
                  {event.type === 'created' ||
                  event.type === 'issue_created' ? (
                    'created this issue'
                  ) : (event.type === 'status_changed' ||
                      event.type === 'status-changed') &&
                    event.fromValue &&
                    event.toValue ? (
                    <>
                      moved this from{' '}
                      <span className="font-medium">{event.fromValue}</span> to{' '}
                      <span className="font-medium">{event.toValue}</span>
                    </>
                  ) : (
                    formatEventType(event.type).toLowerCase()
                  )}
                  {event.type !== 'status-changed' &&
                  event.type !== 'status_changed' &&
                  event.type !== 'created' &&
                  (event.fromValue || event.toValue) ? (
                    <span className="text-fg-muted">
                      : {event.fromValue ?? 'None'} → {event.toValue ?? 'None'}
                    </span>
                  ) : null}
                </p>
                <time
                  className="text-fg-muted text-[11.5px] sm:text-right"
                  dateTime={new Date(event.createdAt * 1000).toISOString()}
                >
                  {formatDateTime(event.createdAt)}
                </time>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-fg-muted text-[12.5px]">No activity yet.</p>
        )}
      </ProjectsCard>
    </ProjectsSection>
  )
}
