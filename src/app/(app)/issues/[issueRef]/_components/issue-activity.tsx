import type { IssueEvent } from '@876/projects/contracts'
import { formatDateTime } from '@/features/projects/format-date'
import { issueEventActor, issueEventText } from '@/features/projects/issue-timeline'

import { ProjectsCard } from '@/design-system/primitives/projects-card'
import {
  ProjectsSection,
  ProjectsSectionHeader,
} from '@/design-system/primitives/projects-section-header'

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
                <p className="text-fg text-small min-w-0">
                  <span className="font-medium">
                    {issueEventActor(event, userLabels)}
                  </span>{' '}
                  {issueEventText(event)}
                </p>
                <time
                  className="text-fg-muted text-caption sm:text-right"
                  dateTime={new Date(event.createdAt * 1000).toISOString()}
                >
                  {formatDateTime(event.createdAt)}
                </time>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-fg-muted text-small">No activity yet.</p>
        )}
      </ProjectsCard>
    </ProjectsSection>
  )
}
