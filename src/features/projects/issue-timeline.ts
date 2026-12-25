import { recordDisplayName } from '@/lib/records/display-name'
import { personLabel } from '@/lib/people/display'
import type { Comment, IssueEvent } from '@876/projects/contracts'

export type IssueTimelineEntry =
  | { kind: 'comment'; comment: Comment; createdAt: number }
  | { kind: 'event'; events: IssueEvent[]; createdAt: number }

const PROPERTY_EVENTS = new Set([
  'status-changed', 'status_changed', 'priority-changed', 'assigned',
  'unassigned', 'project-changed', 'issue.team_changed', 'goal-changed',
  'task-list-changed', 'cycle-changed', 'labeled', 'unlabeled',
  'properties-changed',
])

function sameActor(a: IssueEvent, b: IssueEvent): boolean {
  return (a.actorType ?? 'user') === (b.actorType ?? 'user') &&
    (a.actorId ?? a.actorUserId) === (b.actorId ?? b.actorUserId) &&
    a.actorUserId === b.actorUserId
}

export function buildIssueTimeline(
  events: readonly IssueEvent[],
  comments: readonly Comment[]
): IssueTimelineEntry[] {
  const ordered: IssueTimelineEntry[] = [
    ...events.map((event): IssueTimelineEntry => ({ kind: 'event', events: [event], createdAt: event.createdAt })),
    ...comments.map((comment): IssueTimelineEntry => ({ kind: 'comment', comment, createdAt: comment.createdAt })),
  ].sort((a, b) => a.createdAt - b.createdAt ||
    (a.kind === 'event' ? 0 : 1) - (b.kind === 'event' ? 0 : 1))

  const timeline: IssueTimelineEntry[] = []
  for (const entry of ordered) {
    const previous = timeline.at(-1)
    if (entry.kind === 'event' && previous?.kind === 'event' &&
      PROPERTY_EVENTS.has(entry.events[0].type) &&
      previous.events.every((event) => PROPERTY_EVENTS.has(event.type)) &&
      sameActor(previous.events[0], entry.events[0]) &&
      entry.createdAt - previous.events.at(-1)!.createdAt <= 120) {
      previous.events.push(entry.events[0])
    } else {
      timeline.push(entry)
    }
  }
  return timeline
}

function readable(value: string): string {
  return value.replaceAll('_', ' ').replaceAll('-', ' ').replace(/\s+/g, ' ').trim()
}

function linkTarget(event: IssueEvent): string {
  return event.toValue ?? event.fromValue ?? 'another issue'
}

function lag(event: IssueEvent): string {
  const minutes = event.metadata?.lagMinutes ?? event.metadata?.lag
  if (typeof minutes !== 'number' || minutes === 0) return ''
  const days = minutes / 1440
  return ` with ${Number.isInteger(days) ? `${days} ${days === 1 ? 'day' : 'days'}` : `${minutes} minutes`} lag`
}

/** The API names the cycle; without a name it has been deleted. */
function cycleName(event: IssueEvent): string {
  const name = event.metadata?.cycleName
  return typeof name === 'string' ? name : 'a deleted cycle'
}

export function issueEventText(event: IssueEvent): string {
  const to = event.toValue ? readable(event.toValue) : null
  const from = event.fromValue ? readable(event.fromValue) : null
  const target = linkTarget(event)
  const type = typeof event.metadata?.type === 'string' ? readable(event.metadata.type) : 'finish to start'
  switch (event.type) {
    case 'created': case 'issue_created': return 'created this issue'
    case 'status-changed': case 'status_changed': return `changed status${from ? ` from ${from}` : ''}${to ? ` to ${to}` : ''}`
    case 'closed': return 'closed this issue'
    case 'reopened': return 'reopened this issue'
    case 'priority-changed': return `changed priority${to ? ` to ${to}` : ''}`
    case 'assigned': return `assigned this issue${to ? ` to ${to}` : ''}`
    case 'unassigned': return 'removed the assignee'
    case 'project-changed': return `changed project${to ? ` to ${to}` : ''}`
    case 'issue.team_changed': return `changed team${to ? ` to ${to}` : ''}`
    case 'goal-changed': return `changed goal${to ? ` to ${to}` : ''}`
    case 'task-list-changed': return `changed task list${to ? ` to ${to}` : ''}`
    case 'cycle-changed': return `changed cycle${to ? ` to ${cycleName(event)}` : ''}`
    case 'labeled': return `added label${to ? ` ${to}` : ''}`
    case 'unlabeled': return `removed label${from ? ` ${from}` : ''}`
    case 'properties-changed': return 'changed issue properties'
    case 'duplicate-evidence-added':
      return 'linked evidence from a duplicate Issue'
    case 'relation-added':
      return type === 'blocks' ? `Marked as blocking ${target}` :
        type === 'duplicates' ? `Marked as duplicating ${target}` :
        `Related this issue to ${target}`
    case 'relation-removed': return `Removed the relation to ${target}`
    case 'dependency-added': return `Added a ${type.replaceAll(' ', '-')} dependency on ${target}${lag(event)}`
    case 'dependency-updated': return `Updated the ${type.replaceAll(' ', '-')} dependency on ${target}${lag(event)}`
    case 'dependency-removed': return `Removed the dependency on ${target}`
    default: return readable(event.type).toLowerCase()
  }
}

export function issueEventGroupText(events: readonly IssueEvent[]): string {
  if (events.length === 1) return issueEventText(events[0])
  const subjects = [...new Set(events.map((event) => {
    if (event.type === 'assigned' || event.type === 'unassigned') return 'assignee'
    if (event.type === 'labeled' || event.type === 'unlabeled') return 'labels'
    if (event.type === 'issue.team_changed') return 'team'
    return event.type.replace(/[-_]changed$/, '').replaceAll('-', ' ')
  }))]
  return `changed ${subjects.length === 2 ? subjects.join(' and ') : subjects.join(', ')}`
}

export function issueEventActor(event: IssueEvent, labels: Readonly<Record<string, string>> = {}, agentLabels: Readonly<Record<string, string>> = {}): string {
  if (event.actorType === 'system') return 'System'
  if (event.actorType === 'agent') {
    const principal = event.actorUserId ? labels[event.actorUserId] : undefined
    if (principal) return principal
    const executionId = typeof event.metadata?.executionId === 'string' ? event.metadata.executionId : event.actorId
    const resolved = executionId && Object.hasOwn(agentLabels, executionId)
      ? agentLabels[executionId]
      : null
    const identity = event.metadata?.agentName ?? event.metadata?.modelName ?? event.metadata?.harnessName
    const metadataLabel = recordDisplayName(typeof identity === 'string' && identity.trim() !== executionId ? identity : null, '', event.actorId)
    const label = recordDisplayName(resolved, metadataLabel, executionId)
    return label ? `Agent · ${label}` : 'AI agent'
  }
  const id = event.actorUserId ?? event.actorId
  return personLabel(labels, id, 'Unknown member')
}
