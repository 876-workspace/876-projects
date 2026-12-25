import type { ActivityItem } from '@876/projects'
import type {
  DeliveryEvent,
  GoalEvent,
  InitiativeEvent,
  IssueEvent,
  ProjectOverview,
} from '@876/projects/contracts'
import type { ProjectActivityUnionItem } from '@876/projects/project-reads'

import type { ProjectsActivityEvent } from './to-activity-entry'

/**
 * Reads each history source's own shape as one event. Sentences, values and
 * actors are decided by `toActivityEntry`; these only say where things are.
 */

const issueHref = (ref: string) => `/issues/${encodeURIComponent(ref)}`
const commentLink = (href: string) => ({ label: 'Open comment', href })

export function fromIssueEvent(
  event: IssueEvent,
  issueRef: string
): ProjectsActivityEvent {
  return {
    id: event.id,
    subject: 'issue',
    type: event.type,
    createdAt: event.createdAt,
    actorType: event.actorType ?? (event.actorUserId ? 'user' : 'system'),
    actorUserId: event.actorUserId,
    actorId: event.actorId,
    from: event.fromValue,
    to: event.toValue,
    fromName: event.fromName,
    toName: event.toName,
    metadata: event.metadata,
    ...(event.type === 'comment.added'
      ? { open: commentLink(`${issueHref(issueRef)}#comment-${event.id}`) }
      : {}),
  }
}

export function fromGoalEvent(event: GoalEvent): ProjectsActivityEvent {
  const opens =
    event.type === 'comment-added' || event.type === 'comment-updated'
  return {
    id: event.id,
    subject: 'goal',
    type: event.type,
    createdAt: event.createdAt,
    actorType: event.actorUserId ? 'user' : 'system',
    actorUserId: event.actorUserId,
    from: event.fromValue,
    to: event.toValue,
    fromName: event.fromName,
    toName: event.toName,
    ...(opens
      ? {
          open: commentLink(
            `/goals/${encodeURIComponent(event.goalId)}#goal-comments`
          ),
        }
      : {}),
  }
}

export function fromInitiativeEvent(
  event: InitiativeEvent
): ProjectsActivityEvent {
  return {
    id: event.id,
    subject: 'initiative',
    type: event.type,
    createdAt: event.createdAt,
    actorType: event.actorType,
    actorId: event.actorId,
    from: event.from,
    to: event.to,
    fromName: event.fromName,
    toName: event.toName,
  }
}

/** Where a delivery record is read. */
function deliveryHref(event: DeliveryEvent): string {
  if (event.subjectType === 'execution')
    return `/runs/executions/${event.subjectId}`
  if (event.subjectType === 'report') return `/reports/runs/${event.subjectId}`
  if (event.subjectType === 'run') return `/runs/${event.runId}`
  if (
    event.subjectType === 'delegation-token' ||
    event.subjectType === 'work-handoff'
  )
    return `/runs/${event.runId}?section=executions#executions`
  const section = {
    step: 'steps',
    task: 'tasks',
    brief: 'briefs',
    decision: 'decisions',
    verification: 'verification',
    'development-link': 'development',
  }[event.subjectType]
  return `/runs/${event.runId}?section=${section}#${section}`
}

export function fromDeliveryEvent(event: DeliveryEvent): ProjectsActivityEvent {
  return {
    id: event.id,
    subject: event.subjectType,
    type: event.eventType,
    createdAt: event.occurredAt,
    actorType: event.actorType,
    actorUserId: event.actorUserId,
    actorId: event.actorExecutionId,
    // A run's own events repeat the page they are on.
    metadata: event.metadata,
    ...(event.subjectType === 'run'
      ? {}
      : {
          open: {
            label: `Open ${event.subjectType.replaceAll('-', ' ')}`,
            href: deliveryHref(event),
          },
        }),
  }
}

export function fromProjectItem(
  item: ProjectActivityUnionItem
): ProjectsActivityEvent {
  const isComment = item.eventType === 'comment.added'
  return {
    id: item.id,
    subject: item.entityType,
    type: item.eventType,
    createdAt: item.createdAt,
    actorType: item.actorKind === 'human' ? 'user' : item.actorKind,
    actorId: item.actorId,
    from: item.fromValue,
    to: item.toValue,
    fromName: item.fromName,
    toName: item.toName,
    field: item.field,
    metadata: item.metadata,
    record: {
      noun: item.entityType,
      label: item.entityLabel,
      href: item.href,
    },
    ...(isComment
      ? { open: commentLink(`${item.href}#comment-${item.id}`) }
      : {}),
  }
}

/** The subject each kind of feed row describes. */
const FEED_SUBJECTS: Record<string, string> = {
  post: 'post',
  reply: 'reply',
  comment: 'issue',
  'issue-event': 'issue',
  'goal-event': 'goal',
  'timesheet-event': 'timesheet',
  'automation-run': 'automation',
}

/** What a feed row's record is called in its entry. */
const FEED_NOUNS: Record<string, string> = {
  'work-item': 'issue',
  goal: 'goal',
  discussion: 'post',
}

function feedRecord(item: ActivityItem) {
  if (item.subjectType === 'timesheet')
    return { noun: 'timesheet', label: 'Timesheet', href: '/time' }
  const noun = FEED_NOUNS[item.subjectType]
  return noun && item.href
    ? { noun, label: item.subjectLabel, href: item.href }
    : undefined
}

export function fromFeedItem(item: ActivityItem): ProjectsActivityEvent {
  const agent = item.actor?.kind === 'agent' ? item.actor : null
  const record = feedRecord(item)
  return {
    id: item.id,
    subject: FEED_SUBJECTS[item.kind] ?? item.kind,
    type: item.type,
    createdAt: item.createdAt,
    actorType: agent ? 'agent' : item.actorUserId === null ? 'system' : 'user',
    actorUserId: item.actorUserId,
    actorId: agent?.executionId,
    actorName: agent?.label,
    from: item.fromValue,
    to: item.toValue,
    fromName: item.fromName,
    toName: item.toName,
    ...(agent?.ownerUserId
      ? { metadata: { launchedByUserId: agent.ownerUserId } }
      : {}),
    ...(record ? { record } : {}),
  }
}

export function fromOverviewEvent(
  event: ProjectOverview['recentActivity'][number]
): ProjectsActivityEvent {
  const text = (key: string) => {
    const value = event.metadata[key]
    return typeof value === 'string' || typeof value === 'number'
      ? String(value)
      : null
  }
  return {
    id: event.id,
    subject: 'project',
    type: event.eventType,
    createdAt: event.createdAt,
    actorType: event.actorType,
    actorId: event.actorId,
    from: text('from'),
    to: text('to'),
    field: text('field'),
    metadata: event.metadata,
  }
}
