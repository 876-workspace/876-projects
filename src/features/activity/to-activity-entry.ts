import {
  activityEventKind,
  type ActivityEventKind,
} from '@876/projects/activity-kinds'

import type {
  ActivityChange,
  ActivityEntry,
  ActivityIconKey,
  ActivityResource,
  ActivityText,
  ActivityTone,
} from '@/components/ui/activity'
import {
  resolveActivityAgentIcon,
  type ActivityAgentIdentity,
} from '@/features/projects/activity-agent'

/** One stored event, whichever history it was read from. */
export type ProjectsActivityEvent = {
  id: string
  /** The record the event describes: `issue`, `goal`, `run`, `step`… */
  subject: string
  type: string
  createdAt: number
  actorType: string | null
  actorUserId?: string | null
  /** The execution, for an agent. */
  actorId?: string | null
  /** What the source calls the agent when no execution can be read. */
  actorName?: string | null
  from?: string | null
  to?: string | null
  fromName?: string | null
  toName?: string | null
  field?: string | null
  metadata?: Readonly<Record<string, unknown>> | null
  /** The record to name, in a history that spans several. */
  record?: ActivityResource
  /** Where the entry opens: a comment, a post or a delivery record. */
  open?: { label: string; href: string }
}

export type ActivityContext = {
  /** Names by user id and membership id. */
  people?: Readonly<Record<string, string>>
  /** Agent identities by execution id. */
  agents?: Readonly<Record<string, ActivityAgentIdentity>>
}

type Values = {
  before: string | null
  after: string | null
  detail: ActivityText[]
}

type Sentence = {
  text: string
  icon: ActivityIconKey
  tone?: ActivityTone
  /** The label of the changed field; its two values show under the headline. */
  change?: string
  /** A muted line under the headline. */
  detail?: (event: ProjectsActivityEvent, values: Values) => string | null
  /** Small changes by one actor close together fold into one entry. */
  groups?: boolean
}

function say(
  text: string,
  icon: ActivityIconKey,
  extra: Omit<Sentence, 'text' | 'icon'> = {}
): Sentence {
  return { text, icon, ...extra }
}

const field = (
  text: string,
  change: string,
  icon: ActivityIconKey = 'updated'
): Sentence => say(text, icon, { change, groups: true })

const good = { tone: 'success' } as const
const bad = { tone: 'danger' } as const
const warn = { tone: 'warning' } as const
const info = { tone: 'info' } as const

function metadataText(event: ProjectsActivityEvent, key: string) {
  const value = event.metadata?.[key]
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

/** "title, customFields" → "Title, custom fields". */
function propertyList(event: ProjectsActivityEvent): string | null {
  if (!event.to) return null
  if (event.to === 'position') return 'Position in the list'
  const words = event.to
    .replaceAll(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replaceAll(/\bid(s?)\b/g, '')
    .replaceAll(/\s+,/g, ',')
    .trim()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** A dependency's lag, in days where it is a whole number of them. */
function lag(event: ProjectsActivityEvent): string | null {
  const minutes = event.metadata?.lagMinutes
  if (typeof minutes !== 'number' || minutes === 0) return null
  const days = minutes / 1440
  if (!Number.isInteger(days)) return `${minutes} minutes lag`
  return `${days} ${Math.abs(days) === 1 ? 'day' : 'days'} lag`
}

/** A link between two Issues names the kind of link and the other Issue. */
function linked(event: ProjectsActivityEvent, values: Values): string | null {
  const type = metadataText(event, 'type')
  const parts = [
    type && capitalized(type.replaceAll(/[_-]/g, ' ')),
    values.after ?? values.before,
    lag(event),
  ].filter(Boolean)
  return parts.length ? parts.join(' · ') : null
}

const RELEASE_UNIT = 'Release unit'

const SENTENCES: Record<ActivityEventKind, Sentence> = {
  'issue.created': say('Issue created', 'created', info),
  'issue.status_changed': field('Status changed', 'Status'),
  'issue.work_item_state_changed': field('Status changed', 'Status'),
  'issue.closed': say('Issue closed', 'completed', good),
  'issue.reopened': say('Issue reopened', 'restored', info),
  'issue.priority_changed': field('Priority changed', 'Priority'),
  'issue.assigned': field('Assigned', 'Assignee', 'member'),
  'issue.unassigned': field('Assignee removed', 'Assignee', 'member_removed'),
  'issue.project_changed': field('Project changed', 'Project'),
  'issue.team_changed': field('Team changed', 'Team'),
  'issue.goal_changed': field('Goal changed', 'Goal'),
  'issue.task_list_changed': field('Task list changed', 'Task list'),
  'issue.cycle_changed': field('Cycle changed', 'Cycle', 'schedule'),
  'issue.release_changed': field('Release changed', 'Release'),
  'issue.introduced_in_release_changed': field(
    'Introducing release changed',
    'Introduced in'
  ),
  'issue.labeled': field('Label added', 'Label'),
  'issue.unlabeled': field('Label removed', 'Label'),
  'issue.properties_changed': say('Details edited', 'updated', {
    detail: propertyList,
    groups: true,
  }),
  'issue.identifier_changed': say('Identifier changed', 'updated', {
    change: 'Identifier',
  }),
  'issue.work_kind_changed': field('Work kind changed', 'Work kind'),
  'issue.visibility_changed': say('Client visibility changed', 'security'),
  'issue.archived': say('Issue archived', 'archived'),
  'issue.restored': say('Issue restored', 'restored', info),
  'issue.deleted': say('Issue deleted', 'deleted', bad),
  'issue.relation_added': say('Relation added', 'updated', { detail: linked }),
  'issue.relation_removed': say('Relation removed', 'updated', {
    detail: linked,
  }),
  'issue.dependency_added': say('Dependency added', 'updated', {
    detail: linked,
  }),
  'issue.dependency_updated': say('Dependency updated', 'updated', {
    detail: linked,
  }),
  'issue.dependency_removed': say('Dependency removed', 'updated', {
    detail: linked,
  }),
  'issue.duplicate_marked': say('Marked as a duplicate', 'converted'),
  'issue.duplicate_evidence_added': say(
    'Evidence linked from a duplicate issue',
    'created'
  ),
  'issue.claim_released_early': say('Work claim released early', 'warning', {
    ...warn,
  }),
  'issue.plan_superseded': say('Plan superseded', 'converted'),
  'issue.branch_created': say('Branch created', 'created', {
    detail: (event) => metadataText(event, 'branch'),
  }),
  'issue.github_linkback': say('GitHub link back recorded', 'system'),
  'issue.github_cancel_closes_pull_request': say(
    'GitHub pull request close recorded',
    'system'
  ),
  'issue.github_issue_linked': say('GitHub issue linked', 'created'),
  'issue.github_issue_published': say('Published to GitHub', 'sent', info),
  'issue.github_issue_unlinked': say('GitHub issue unlinked', 'deleted'),
  'issue.github_issue_updated': say('GitHub issue updated', 'updated'),
  'issue.github_issue_closed_remotely': say(
    'GitHub issue closed on GitHub',
    'completed'
  ),
  'issue.github_issue_reopened_remotely': say(
    'GitHub issue reopened on GitHub',
    'restored'
  ),
  'issue.github_issue_refreshed': say('GitHub issue refreshed', 'system'),

  'goal.created': say('Goal created', 'created', info),
  'goal.updated': say('Goal updated', 'updated'),
  'goal.status_changed': field('Status changed', 'Status'),
  'goal.comment_added': say('Commented', 'comment'),
  'goal.comment_updated': say('Comment edited', 'comment'),
  'goal.comment_deleted': say('Comment deleted', 'deleted'),
  'goal.custom_fields_updated': say('Custom fields updated', 'updated'),

  'project.status_changed': field('Status changed', 'Status'),
  'project.health_changed': field('Health changed', 'Health'),
  'project.lead_changed': field('Lead changed', 'Lead', 'member'),
  'project.dates_changed': field('Dates changed', 'Date', 'schedule'),
  'project.team_added': field('Team added', 'Team', 'member'),
  'project.team_removed': field('Team removed', 'Team', 'member_removed'),
  'project.member_added': field('Member added', 'Member', 'member'),
  'project.member_removed': field('Member removed', 'Member', 'member_removed'),
  'project.dependency_added': field('Dependency added', 'Blocked by'),
  'project.dependency_removed': field('Dependency removed', 'Blocked by'),
  'project.archived': say('Project archived', 'archived'),
  'project.restored': say('Project restored', 'restored', info),
  'project.updated': say('Project updated', 'updated'),
  'project.github_merge_settings_changed': say(
    'GitHub merge settings changed',
    'settings'
  ),

  'initiative.created': say('Initiative created', 'created', info),
  'initiative.status_changed': field('Status changed', 'Status'),
  'initiative.health_changed': field('Health changed', 'Health'),
  'initiative.owner_changed': field('Owner changed', 'Owner', 'member'),
  'initiative.lead_team_changed': field('Lead team changed', 'Lead team'),
  'initiative.dates_changed': field('Dates changed', 'Date', 'schedule'),
  'initiative.project_attached': field('Project attached', 'Project'),
  'initiative.project_detached': field('Project detached', 'Project'),
  'initiative.parent_changed': field('Initiative moved', 'Parent'),
  'initiative.update_published': say('Update published', 'sent', info),
  'initiative.archived': say('Initiative archived', 'archived'),
  'initiative.restored': say('Initiative restored', 'restored', info),

  'release.created': say('Release created', 'created', info),
  'release.updated': say('Release updated', 'updated'),
  'release.status_changed': say('Release status changed', 'updated', {
    change: 'Status',
  }),
  'release.deleted': say('Release deleted', 'deleted', bad),
  'release.prepared': say('Release prepared', 'completed'),
  'release.deployment_recorded': say('Deployment recorded', 'sent', info),
  'release.unit_created': say(`${RELEASE_UNIT} created`, 'created'),
  'release.unit_updated': say(`${RELEASE_UNIT} updated`, 'updated'),
  'release.change_entry_created': say('Change entry added', 'created'),
  'release.deploy_freeze_overridden': say(
    'Deploy freeze overridden',
    'warning',
    {
      ...warn,
    }
  ),
  'release.notes_updated': say('Release notes updated', 'updated'),
  'release.notes_approved': say('Release notes approved', 'completed', good),

  'plan.created': say('Plan created', 'plan', info),
  'plan.updated': say('Plan updated', 'updated'),
  'plan.revised': say('Plan revised', 'updated'),
  'plan.status_changed': field('Plan status changed', 'Status'),

  'run.created': say('Run created', 'created', info),
  'run.status_changed': field('Run status changed', 'Status'),
  'run.completed': say('Run completed', 'completed', good),
  'run.failed': say('Run failed', 'failed', bad),
  'delivery.finalized': say('Delivery finalized', 'completed', good),
  'delivery.issue_lifecycle_retried': say(
    'Issue status update retried',
    'system'
  ),
  'delivery.resume_requested': say('Resume requested', 'reminder'),
  'step.created': say('Step added', 'created'),
  'step.status_changed': field('Step status changed', 'Status'),
  'brief.created': say('Brief created', 'created'),
  'brief.dispatched': say('Brief dispatched', 'sent', info),
  'execution.created': say('Agent session created', 'created'),
  'execution.continued': say('Agent session continued', 'restored'),
  'execution.delegated': say('Work delegated', 'sent', info),
  'execution.runtime_attribution_changed': say(
    'Agent runtime changed',
    'settings'
  ),
  'execution.late_exit_recorded': say('Late exit recorded', 'warning', warn),
  'execution.corrected_by_late_exit_fact': say(
    'Outcome corrected after a late exit',
    'updated'
  ),
  'execution.started': say('Agent started', 'system', info),
  'execution.stage_changed': say('Agent stage changed', 'system'),
  'execution.completed': say('Agent finished', 'completed', good),
  'execution.failed': say('Agent failed', 'failed', bad),
  'execution.canceled': say('Agent canceled', 'suspended'),
  'execution.interrupted': say('Agent interrupted', 'warning', warn),
  'execution.quota_exhausted': say('Agent ran out of quota', 'limit', warn),
  'execution.killed': say('Agent stopped', 'suspended', bad),
  'execution.accepted': say('Result accepted', 'completed', good),
  'execution.changed_by_admin': say(
    'Agent changed by an administrator',
    'security'
  ),
  'execution.reconciliation_finding': say(
    'Reconciliation finding recorded',
    'warning',
    warn
  ),
  'execution_policy.allowed': say('Launch allowed by policy', 'security'),
  'execution_policy.refused': say('Launch refused by policy', 'security', warn),
  'report.submitted': say('Report submitted', 'sent', info),
  'report.finalized': say('Report finalized', 'completed', good),
  'report.superseded': say('Report superseded', 'converted'),
  'decision.created': say('Decision recorded', 'created'),
  'decision.accepted': say('Decision accepted', 'completed', good),
  'decision.rejected': say('Decision rejected', 'failed', bad),
  'decision.superseded': say('Decision superseded', 'converted'),
  'verification.created': say('Check added', 'created'),
  'verification.passed': say('Check passed', 'completed', good),
  'verification.failed': say('Check failed', 'failed', bad),
  'verification.skipped': say('Check skipped', 'suspended'),
  'development_link.created': say('Development link added', 'created'),
  'task.created': say('Task added', 'created'),
  'task.status_changed': field('Task status changed', 'Status'),
  'tasks.synced': say('Tasks updated', 'updated'),
  'archive.accessed': say('Archive opened', 'viewed'),
  'delegation_token.issued': say('Delegation token issued', 'key'),
  'delegation_token.rotated': say('Delegation token rotated', 'key'),
  'delegation_token.revoked': say('Delegation token revoked', 'key', warn),
  'work_handoff.created': say('Handoff created', 'sent', info),

  'automation.succeeded': say('Automation ran', 'system'),
  'automation.failed': say('Automation failed', 'failed', bad),
  'automation.skipped': say('Automation skipped', 'system'),
  'automation.shadow_only': say('Automation simulated', 'system'),
  'timesheet.status_changed': field('Timesheet status changed', 'Status'),
  'post.posted': say('Posted', 'comment'),
  'reply.replied_to_post': say('Replied to a post', 'comment'),
  'comment.added': say('Commented', 'comment'),
}

const UNKNOWN: Sentence = say('Activity recorded', 'system')

/** A stored record or execution id, which is never shown. */
const RECORD_ID = /^[a-z]{2,10}_(?=[0-9a-z]*\d)[0-9a-z]{8,}$/i
/** A stored enum such as `in_progress` or `on-track`. */
const SLUG = /^[a-z]+(?:[_-][a-z]+)*$/
const UNIX_SECONDS = /^\d{9,11}$/
/** Longer than this, or on several lines, is not set side by side. */
const LONG_TEXT = 80

function capitalized(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1)
}

/**
 * A stored value as a person reads it, or null when there is nothing to show:
 * an id nobody can name, or structured data.
 */
function displayValue(
  value: string | null | undefined,
  name: string | null | undefined,
  people: Readonly<Record<string, string>>
): string | null {
  if (name) return name
  if (value === null || value === undefined || value === '') return null
  if (people[value]) return people[value]
  if (RECORD_ID.test(value) || /^[[{"]/.test(value)) return null
  if (value === 'true') return 'On'
  if (value === 'false') return 'Off'
  if (UNIX_SECONDS.test(value))
    return new Date(Number(value) * 1000).toLocaleDateString('en-US', {
      timeZone: 'UTC',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })
  if (SLUG.test(value)) return capitalized(value.replaceAll(/[_-]/g, ' '))
  return value
}

function valuesOf(
  event: ProjectsActivityEvent,
  people: Readonly<Record<string, string>>
): Values {
  // Lead changes keep the person beside the membership id they are stored by.
  const from =
    metadataText(event, 'fromUserId') ??
    event.from ??
    metadataText(event, 'fromStatus')
  const to =
    metadataText(event, 'toUserId') ??
    event.to ??
    metadataText(event, 'toStatus')
  return {
    before: displayValue(
      from,
      event.fromName ?? metadataText(event, 'fromName'),
      people
    ),
    after: displayValue(
      to,
      event.toName ?? metadataText(event, 'toName'),
      people
    ),
    detail: [],
  }
}

const DATE_LABELS: Record<string, string> = {
  startDate: 'Start date',
  targetDate: 'Target date',
  startDatePrecision: 'Start date precision',
  targetDatePrecision: 'Target date precision',
}

function changeOf(
  event: ProjectsActivityEvent,
  sentence: Sentence,
  values: Values
): ActivityChange | undefined {
  if (!sentence.change) return undefined
  const { before, after } = values
  if (before === null && after === null) return undefined
  const long = [before, after].some(
    (value) =>
      value !== null && (value.length > LONG_TEXT || value.includes('\n'))
  )
  const name = event.field ?? metadataText(event, 'field')
  return {
    label: (name && DATE_LABELS[name]) || sentence.change,
    before,
    after,
    ...(long ? { long } : {}),
  }
}

function isAgent(event: ProjectsActivityEvent): boolean {
  return event.actorType === 'agent' || event.actorType === 'execution'
}

function executionOf(event: ProjectsActivityEvent): string | null {
  return metadataText(event, 'executionId') ?? event.actorId ?? null
}

function actorOf(
  event: ProjectsActivityEvent,
  { people = {}, agents = {} }: ActivityContext
): Pick<ActivityEntry, 'actor' | 'actorMark'> {
  if (isAgent(event)) {
    const executionId = executionOf(event)
    const agent = executionId ? agents[executionId] : undefined
    const stored =
      event.actorName ??
      metadataText(event, 'agentName') ??
      metadataText(event, 'modelName') ??
      metadataText(event, 'harnessName')
    const label =
      agent?.label ?? (stored && !RECORD_ID.test(stored) ? stored : 'Agent')
    const launcherId = metadataText(event, 'launchedByUserId')
    const launcher =
      (launcherId ? people[launcherId] : undefined) ?? agent?.launchedBy
    const mark = resolveActivityAgentIcon({
      actor: agent,
      label,
      metadata: event.metadata ? { ...event.metadata } : null,
    })
    return {
      actor: launcher ? `${label}, launched by ${launcher}` : label,
      actorMark: { iconKey: mark.iconKey, name: mark.iconName },
    }
  }
  if (event.actorType === 'system') return { actor: 'System' }
  const id = event.actorUserId ?? event.actorId
  if (!id) return { actor: 'System' }
  return { actor: people[id] ?? 'Former member' }
}

export function toActivityEntry(
  event: ProjectsActivityEvent,
  context: ActivityContext = {}
): ActivityEntry {
  const kind = activityEventKind(event.subject, event.type)
  const sentence = kind ? SENTENCES[kind] : UNKNOWN
  const values = valuesOf(event, context.people ?? {})
  const change = changeOf(event, sentence, values)

  const detail: ActivityText[] = []
  if (event.record) detail.push({ resource: event.record })
  const line = sentence.detail?.(event, values)
  if (line) detail.push(...(detail.length ? [' · ', line] : [line]))
  if (event.open) {
    const link = {
      resource: {
        noun: 'record',
        label: event.open.label,
        href: event.open.href,
      },
    }
    detail.push(...(detail.length ? [' · ', link] : [link]))
  }

  return {
    id: event.id,
    occurredAt: event.createdAt,
    icon: sentence.icon,
    tone: sentence.tone ?? 'neutral',
    ...actorOf(event, context),
    sentence: [sentence.text],
    ...(detail.length ? { detail } : {}),
    ...(change ? { change } : {}),
  }
}

const GROUP_SECONDS = 120

function actorKey(event: ProjectsActivityEvent): string {
  return [event.actorType, event.actorId, event.actorUserId].join(':')
}

function groups(event: ProjectsActivityEvent): boolean {
  const kind = activityEventKind(event.subject, event.type)
  return Boolean(kind && SENTENCES[kind].groups)
}

/**
 * Entries for events that arrive newest first. Field changes one actor made to
 * one record within two minutes fold under the newest of them.
 */
export function toActivityEntries(
  events: readonly ProjectsActivityEvent[],
  context: ActivityContext = {}
): ActivityEntry[] {
  const entries: ActivityEntry[] = []
  let head: { event: ProjectsActivityEvent; last: number } | null = null
  for (const event of events) {
    const entry = toActivityEntry(event, context)
    if (
      head &&
      groups(event) &&
      actorKey(event) === actorKey(head.event) &&
      event.record?.href === head.event.record?.href &&
      head.last - event.createdAt <= GROUP_SECONDS
    ) {
      const parent = entries.at(-1)!
      parent.children = [...(parent.children ?? []), entry]
      head.last = event.createdAt
      continue
    }
    entries.push(entry)
    head = groups(event) ? { event, last: event.createdAt } : null
  }
  return entries
}
