import {
  encodeIssueFilterParam,
  type IssueFilter,
  type StatusUpdate,
} from '@876/projects/contracts'
import {
  projectProgressSchema,
  type ProjectProgress,
  type ProjectProgressHistory,
} from '@876/projects/project-progress'

/** An Update older than this no longer describes the Project. */
export const STALE_UPDATE_SECONDS = 14 * 24 * 60 * 60

export function formatAge(seconds: number, now: number): string {
  const delta = Math.max(0, now - seconds)
  const days = Math.floor(delta / 86_400)
  if (days >= 1) return days === 1 ? '1 day ago' : `${days} days ago`
  const hours = Math.floor(delta / 3600)
  if (hours >= 1) return hours === 1 ? '1 hour ago' : `${hours} hours ago`
  return 'less than an hour ago'
}

export type HealthPresentation = {
  label: string
  /** Full sentence for screen readers and the tooltip; never colour alone. */
  description: string
  stale: boolean
  ageLabel: string | null
}

const HEALTH_LABELS: Record<string, string> = {
  'on-track': 'On track',
  'at-risk': 'At risk',
  'off-track': 'Off track',
}

export function presentHealth(
  health: string,
  latestPublishedAt: number | null,
  now: number
): HealthPresentation {
  const ageLabel =
    latestPublishedAt === null ? null : formatAge(latestPublishedAt, now)
  const stale =
    latestPublishedAt !== null && now - latestPublishedAt > STALE_UPDATE_SECONDS
  if (health === 'no-signal' || !HEALTH_LABELS[health])
    return {
      label: 'No update yet',
      description: ageLabel
        ? `No health signal. Latest update ${ageLabel}.`
        : 'No health signal. No update has been posted.',
      stale,
      ageLabel,
    }
  const label = HEALTH_LABELS[health]
  return {
    label,
    description: stale
      ? `${label}, but stale: the latest update was ${ageLabel}.`
      : `${label}. Latest update ${ageLabel ?? 'unknown'}.`,
    stale,
    ageLabel,
  }
}

/** A ratio of null means there is nothing to measure, which is never 0%. */
export function formatRatio(ratio: number | null): string {
  return ratio === null ? 'Nothing to measure' : `${Math.round(ratio * 100)}%`
}

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

/** Labels a date at the precision the author chose; never invents a day. */
export function formatPrecisionDate(
  seconds: number | null,
  precision: string
): string {
  if (seconds === null) return 'Not set'
  const date = new Date(seconds * 1000)
  const year = date.getUTCFullYear()
  const month = date.getUTCMonth()
  switch (precision) {
    case 'year':
      return String(year)
    case 'half':
      return `H${month < 6 ? 1 : 2} ${year}`
    case 'quarter':
      return `Q${Math.floor(month / 3) + 1} ${year}`
    case 'month':
      return `${MONTHS[month]} ${year}`
    default:
      return `${date.getUTCDate()} ${MONTHS[month]} ${year}`
  }
}

export type Actor = {
  kind: 'agent' | 'human' | 'automation' | 'unknown'
  label: string
  ownerUserId: string | null
}

function actorRecord(update: Pick<StatusUpdate, 'actor'>) {
  return (update.actor ?? {}) as Record<string, unknown>
}

/**
 * Who wrote an Update. Agents keep their own name and their human owner; a
 * missing name falls back to "Agent", never to "System".
 */
export function describeAuthor(
  update: Pick<
    StatusUpdate,
    'actor' | 'source' | 'authorUserId' | 'authorExecutionId'
  >,
  memberLabels: Readonly<Record<string, string>>
): string {
  const actor = actorRecord(update)
  const kind = actor.kind
  if (kind === 'agent' || update.authorExecutionId) {
    const name = typeof actor.label === 'string' ? actor.label : 'Agent'
    const owner =
      typeof actor.ownerUserId === 'string'
        ? (memberLabels[actor.ownerUserId] ?? null)
        : null
    return owner ? `Written by ${name} · Owner ${owner}` : `Written by ${name}`
  }
  if (update.source === 'automation') return 'Posted by automation'
  const userId =
    update.authorUserId ??
    (typeof actor.userId === 'string' ? actor.userId : null)
  const person = userId ? memberLabels[userId] : null
  return person ? `Written by ${person}` : 'Written by a member'
}

export function activityActorLabel(
  actorType: string,
  actorId: string | null,
  memberLabels: Readonly<Record<string, string>>
): { kind: 'Person' | 'Agent' | 'System'; name: string } {
  if (actorType === 'user' || actorType === 'human')
    return {
      kind: 'Person',
      name: (actorId && memberLabels[actorId]) || 'A member',
    }
  if (actorType === 'execution' || actorType === 'agent')
    return { kind: 'Agent', name: 'An agent' }
  return { kind: 'System', name: 'System' }
}

export function describeActivity(eventType: string): string {
  const known: Record<string, string> = {
    'project.status_changed': 'changed the status',
    'project.health_changed': 'changed the health',
    'project.dates_changed': 'changed the dates',
    'project.lead_changed': 'changed the lead',
    'project.lead_team_changed': 'changed the lead Team',
    'project.team_added': 'added a Team',
    'project.team_removed': 'removed a Team',
    'project.archived': 'archived the Project',
    'project.restored': 'restored the Project',
  }
  return (
    known[eventType] ??
    eventType
      .replace(/^project\./, '')
      .replaceAll(/[._-]/g, ' ')
      .trim()
  )
}

export type ProgressDelta = { label: string; from: number; to: number }

/**
 * Deltas against the snapshot stored on the latest Update, not against any
 * other current data. Returns null when the snapshot is absent or unreadable.
 */
export function sinceLastUpdate(
  update: Pick<StatusUpdate, 'progress'> | null,
  current: ProjectProgress
): ProgressDelta[] | null {
  if (!update?.progress) return null
  const parsed = projectProgressSchema.safeParse(update.progress)
  if (!parsed.success) return null
  const then = parsed.data
  const rows: ProgressDelta[] = [
    {
      label: 'Work completed',
      from: then.work.completed,
      to: current.work.completed,
    },
    { label: 'Work in scope', from: then.work.total, to: current.work.total },
    { label: 'Active Runs', from: then.runs.active, to: current.runs.active },
    { label: 'Failed Runs', from: then.runs.failed, to: current.runs.failed },
    {
      label: 'Verification pending',
      from: then.verification.pending,
      to: current.verification.pending,
    },
    {
      label: 'Verification failed',
      from: then.verification.failed,
      to: current.verification.failed,
    },
    {
      label: 'Docs pending',
      from: then.documentation.pending,
      to: current.documentation.pending,
    },
  ]
  return rows.filter((row) => row.from !== row.to)
}

export function summarizeWorkGraph(history: ProjectProgressHistory): string {
  const { points } = history
  if (points.length === 0) return 'No Work history yet.'
  const first = points[0]!
  const last = points.at(-1)!
  const remaining = Math.max(0, last.scope - last.completed)
  const days = points.length
  return `Over ${days} ${days === 1 ? 'day' : 'days'}, scope went from ${first.scope} to ${last.scope} Issues and ${first.completed} to ${last.completed} completed. ${remaining} remaining.`
}

export type ReadinessCheck = {
  id: string
  label: string
  /** Remaining records; 0 means the check passes. */
  remaining: number
  dimension: 'work' | 'runs' | 'verification' | 'documentation'
  bucket: string
}

/** Readiness is advisory: it lists what is left and never completes anything. */
export function readinessChecks(progress: ProjectProgress): ReadinessCheck[] {
  return [
    {
      id: 'work-started',
      label: 'Work in progress',
      remaining: progress.work.started,
      dimension: 'work',
      bucket: 'started',
    },
    {
      id: 'work-not-started',
      label: 'Work not started',
      remaining: progress.work.notStarted,
      dimension: 'work',
      bucket: 'notStarted',
    },
    {
      id: 'runs',
      label: 'Active Runs',
      remaining: progress.runs.active,
      dimension: 'runs',
      bucket: 'active',
    },
    {
      id: 'verification-failed',
      label: 'Failed verification',
      remaining: progress.verification.failed,
      dimension: 'verification',
      bucket: 'failed',
    },
    {
      id: 'verification-pending',
      label: 'Pending verification',
      remaining: progress.verification.pending,
      dimension: 'verification',
      bucket: 'pending',
    },
    {
      id: 'docs',
      label: 'Docs awaiting reconciliation',
      remaining: progress.documentation.pending,
      dimension: 'documentation',
      bucket: 'pending',
    },
  ]
}

export type ProjectIssueView =
  'open' | 'in-progress' | 'blocked' | 'overdue' | 'completed'

function issueFilter(children: IssueFilter['root']['children']): IssueFilter {
  return { v: 1, root: { kind: 'group', op: 'and', children } }
}

/** The Issues list for one Project and view; every headline count links here. */
export function projectIssuesHref(
  projectId: string,
  view: ProjectIssueView,
  now: number
): string {
  const params = new URLSearchParams({ project: projectId })
  switch (view) {
    case 'open':
      params.set('status', 'active')
      break
    case 'in-progress':
      params.set('status', 'started')
      break
    case 'completed':
      params.set('status', 'completed')
      break
    case 'blocked':
      params.set('status', 'active')
      params.set(
        'f',
        encodeIssueFilterParam(
          issueFilter([
            {
              kind: 'condition',
              field: 'blocked',
              operator: 'is',
              value: true,
            },
          ])
        )
      )
      break
    case 'overdue':
      params.set('status', 'active')
      params.set(
        'f',
        encodeIssueFilterParam(
          issueFilter([
            {
              kind: 'condition',
              field: 'dueDate',
              operator: 'before',
              value: now,
            },
          ])
        )
      )
      break
  }
  return `/issues?${params.toString()}`
}
