import type { IssueEvent } from '@876/projects/contracts'
import {
  activityAgentLabels,
  issueEventExecutionId,
  resolveActivityAgentIcon,
  type ActivityAgentIdentity,
} from '@/features/projects/activity-agent'
import { ActivityAgentMark } from '@/features/projects/components/activity-agent-mark'
import { formatDateTime } from '@/features/projects/format-date'
import {
  issueEventActor,
  issueEventText,
} from '@/features/projects/issue-timeline'
import { Section, SectionHeader } from '@/components/patterns/section'
import { Card, CardContent } from '@/design-system/data/card'

/**
 * Projects-native issue activity timeline. Replaces the shared
 * IssueActivityPanel.
 */
export function IssueActivityTimeline({
  events,
  userLabels = {},
  agentLabels = {},
  agentActors = {},
}: {
  events: readonly IssueEvent[]
  userLabels?: Readonly<Record<string, string>>
  agentLabels?: Readonly<Record<string, string>>
  agentActors?: Readonly<Record<string, ActivityAgentIdentity>>
}) {
  const mergedAgentLabels = {
    ...activityAgentLabels(agentActors),
    ...agentLabels,
  }
  return (
    <Section aria-label="Activity" className="min-w-0">
      <SectionHeader title="Activity" />
      <Card>
        <CardContent>
          {events.length ? (
            <ol aria-label="Activity timeline" className="border-line border-l">
              {events.map((event) => {
                const actorText = issueEventActor(
                  event,
                  userLabels,
                  mergedAgentLabels
                )
                const executionId = issueEventExecutionId(event)
                const agentMark =
                  event.actorType === 'agent'
                    ? resolveActivityAgentIcon({
                        actor: executionId ? agentActors[executionId] : null,
                        label:
                          (executionId
                            ? mergedAgentLabels[executionId]
                            : null) ?? issueEventActor(event, {}, mergedAgentLabels),
                        metadata: event.metadata,
                      })
                    : null
                return (
                  <li
                    key={event.id}
                    className="relative grid gap-1 pb-5 pl-5 last:pb-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
                  >
                    <span className="bg-fg-muted absolute top-1.5 -left-[3px] size-1.5 rounded-full" />
                    <p className="text-fg text-small min-w-0">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        {agentMark ? (
                          <ActivityAgentMark
                            iconKey={agentMark.iconKey}
                            name={agentMark.iconName}
                            announce={Boolean(event.actorUserId && userLabels[event.actorUserId])}
                          />
                        ) : null}
                        {actorText}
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
                )
              })}
            </ol>
          ) : (
            <p className="text-fg-muted text-small">No activity yet.</p>
          )}
        </CardContent>
      </Card>
    </Section>
  )
}
