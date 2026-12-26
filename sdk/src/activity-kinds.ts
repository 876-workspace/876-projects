import { DELIVERY_EVENT_TYPES } from './delivery-provenance-types.js'

/**
 * The vocabulary of record history: every event kind a Projects surface draws,
 * and the filters a history read accepts.
 */

export const ACTIVITY_FILTERS = [
  'all',
  'comments',
  'changes',
  'agents',
] as const
export type ActivityFilter = (typeof ACTIVITY_FILTERS)[number]

export type ActivityFilterQuery = {
  /**
   * Narrows a history read to comments, changes or agents. Sending it, even as
   * `all`, returns history newest first with comments and record names.
   */
  kind?: ActivityFilter
  /** A user id or an execution id: only what that actor did. */
  actor?: string
}

export function appendActivityFilter(
  search: URLSearchParams,
  query: ActivityFilterQuery
): void {
  if (query.kind) search.set('kind', query.kind)
  if (query.actor) search.set('actor', query.actor)
}

export const PROJECT_EVENT_TYPES = [
  'status_changed',
  'health_changed',
  'lead_changed',
  'dates_changed',
  'team_added',
  'team_removed',
  'member_added',
  'member_removed',
  'dependency_added',
  'dependency_removed',
  'archived',
  'restored',
] as const
export type ProjectEventType = (typeof PROJECT_EVENT_TYPES)[number]

export const INITIATIVE_EVENT_TYPES = [
  'created',
  'status_changed',
  'health_changed',
  'owner_changed',
  'lead_team_changed',
  'dates_changed',
  'project_attached',
  'project_detached',
  'parent_changed',
  'update_published',
  'archived',
  'restored',
] as const
export type InitiativeEventType = (typeof INITIATIVE_EVENT_TYPES)[number]

export const RELEASE_EVENT_TYPES = [
  'created',
  'updated',
  'status_changed',
  'deleted',
  'prepared',
  'deployment_recorded',
  'unit_created',
  'unit_updated',
  'change_entry_created',
  'deploy_freeze_overridden',
  'notes_updated',
  'notes_approved',
] as const
export type ReleaseEventType = (typeof RELEASE_EVENT_TYPES)[number]

const ISSUE_ACTIVITY_TYPES = [
  'created',
  'status_changed',
  'work_item_state_changed',
  'closed',
  'reopened',
  'priority_changed',
  'assigned',
  'unassigned',
  'project_changed',
  'team_changed',
  'goal_changed',
  'task_list_changed',
  'cycle_changed',
  'release_changed',
  'introduced_in_release_changed',
  'labeled',
  'unlabeled',
  'properties_changed',
  'identifier_changed',
  'work_kind_changed',
  'visibility_changed',
  'archived',
  'restored',
  'deleted',
  'relation_added',
  'relation_removed',
  'dependency_added',
  'dependency_updated',
  'dependency_removed',
  'duplicate_marked',
  'duplicate_evidence_added',
  'claim_released_early',
  'plan_superseded',
  'branch_created',
  'github_linkback',
  'github_cancel_closes_pull_request',
  'github_issue_linked',
  'github_issue_published',
  'github_issue_unlinked',
  'github_issue_updated',
  'github_issue_closed_remotely',
  'github_issue_reopened_remotely',
  'github_issue_refreshed',
] as const

const GOAL_ACTIVITY_TYPES = [
  'created',
  'updated',
  'status_changed',
  'comment_added',
  'comment_updated',
  'comment_deleted',
  'custom_fields_updated',
] as const

const PLAN_ACTIVITY_TYPES = [
  'created',
  'updated',
  'revised',
  'status_changed',
] as const

const AUTOMATION_ACTIVITY_TYPES = [
  'succeeded',
  'failed',
  'skipped',
  'shadow_only',
] as const

type Normalized<Type extends string> =
  Type extends `${infer Head}-${infer Tail}`
    ? Normalized<`${Head}_${Tail}`>
    : Type

function normalize<Type extends string>(type: Type): Normalized<Type> {
  return type.toLowerCase().replaceAll('-', '_') as Normalized<Type>
}

function scoped<Subject extends string, Type extends string>(
  subject: Subject,
  types: readonly Type[]
): `${Subject}.${Type}`[] {
  return types.map((type) => `${subject}.${type}` as const)
}

export const ACTIVITY_EVENT_KINDS = [
  ...new Set([
    ...scoped('issue', ISSUE_ACTIVITY_TYPES),
    ...scoped('goal', GOAL_ACTIVITY_TYPES),
    ...scoped('project', [
      ...PROJECT_EVENT_TYPES,
      'updated',
      'github_merge_settings_changed',
    ] as const),
    ...scoped('initiative', INITIATIVE_EVENT_TYPES),
    ...scoped('release', RELEASE_EVENT_TYPES),
    ...scoped('plan', PLAN_ACTIVITY_TYPES),
    ...scoped('run', ['created', 'status_changed', 'completed'] as const),
    ...DELIVERY_EVENT_TYPES.map(normalize),
    ...scoped('automation', AUTOMATION_ACTIVITY_TYPES),
    'timesheet.status_changed' as const,
    'post.posted' as const,
    'reply.replied_to_post' as const,
    'comment.added' as const,
  ]),
]
export type ActivityEventKind = (typeof ACTIVITY_EVENT_KINDS)[number]

const KNOWN_KINDS: ReadonlySet<string> = new Set(ACTIVITY_EVENT_KINDS)

/**
 * The kind of a stored event. `subject` is the record the source describes;
 * `type` is the stored type, with or without its own `<subject>.` prefix.
 * Returns null for a kind this version does not know.
 */
export function activityEventKind(
  subject: string,
  type: string
): ActivityEventKind | null {
  const normalized = normalize(type)
  const prefix = normalize(subject)
  const bare = normalized.startsWith(`${prefix}_`)
    ? normalized.slice(prefix.length + 1)
    : normalized
  const candidates = [
    // Already a full kind, such as `release.created` on a project record.
    normalized,
    `${prefix}.${bare}`,
    `${prefix}.${normalized.replaceAll('.', '_')}`,
  ]
  const match = candidates.find((candidate) => KNOWN_KINDS.has(candidate))
  return (match as ActivityEventKind | undefined) ?? null
}
