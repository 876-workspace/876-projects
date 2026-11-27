import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as tenants from '../tenants/index.js'
import * as repository from './reactions.repository.js'
import type {
  ListReactionsQuery,
  ReactionSubjectType,
  ToggleReactionBody,
} from './reactions.schemas.js'
import {
  summarizeReactions,
  type ReactionSummary,
  type SerializedReactionToggle,
} from './reactions.serializers.js'

export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

const NOT_FOUND: Record<ReactionSubjectType, string> = {
  issue_comment: 'projects/comment-not-found',
  status_update: 'projects/status-update-not-found',
  status_update_comment: 'projects/status-update-comment-not-found',
  discussion_post: 'projects/discussion-post-not-found',
}

/**
 * Read authorization owned by the Issues module (Team access). Supplied by
 * the caller so this service does not duplicate the policy.
 */
export type IssueReadAccess = (issueId: string) => Promise<boolean>
export type ProjectReadAccess = (projectId: string) => Promise<boolean>

async function resolveReadable(
  organizationId: string,
  subjectType: ReactionSubjectType,
  subjectId: string,
  canReadIssue: IssueReadAccess,
  canReadProject?: ProjectReadAccess
): Promise<ServiceResult<{ tenantId: string }>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const notFound = {
    data: null,
    error: getError(NOT_FOUND[subjectType] as 'projects/comment-not-found'),
  }
  if (!(await repository.subjectReadable(tenant.id, subjectType, subjectId)))
    return notFound
  if (subjectType === 'issue_comment') {
    const issueId = await repository.commentIssueId(tenant.id, subjectId)
    if (!issueId || !(await canReadIssue(issueId))) return notFound
  } else if (canReadProject) {
    const projectId = await repository.subjectProjectId(
      tenant.id,
      subjectType,
      subjectId
    )
    if (projectId && !(await canReadProject(projectId))) return notFound
  }
  return { data: { tenantId: tenant.id }, error: null }
}

/**
 * Batch-loads reaction summaries for one page of subjects (one query).
 * Subjects without reactions map to an empty list.
 */
export async function summariesFor(
  tenantId: string,
  subjectType: ReactionSubjectType,
  subjectIds: readonly string[],
  viewerUserId: string | null
): Promise<Map<string, ReactionSummary[]>> {
  const rows = await repository.listForSubjects(
    tenantId,
    subjectType,
    subjectIds
  )
  return summarizeReactions(rows, viewerUserId)
}

export async function list(
  organizationId: string,
  query: ListReactionsQuery,
  viewerUserId: string | null,
  canReadIssue: IssueReadAccess,
  canReadProject?: ProjectReadAccess
): Promise<ServiceResult<ReactionSummary[]>> {
  const readable = await resolveReadable(
    organizationId,
    query.subjectType,
    query.subjectId,
    canReadIssue,
    canReadProject
  )
  if (readable.error) return { data: null, error: readable.error }
  const map = await summariesFor(
    readable.data.tenantId,
    query.subjectType,
    [query.subjectId],
    viewerUserId
  )
  return { data: map.get(query.subjectId) ?? [], error: null }
}

export async function toggle(
  organizationId: string,
  body: ToggleReactionBody,
  userId: string,
  canReadIssue: IssueReadAccess,
  canReadProject?: ProjectReadAccess
): Promise<ServiceResult<SerializedReactionToggle>> {
  const readable = await resolveReadable(
    organizationId,
    body.subjectType,
    body.subjectId,
    canReadIssue,
    canReadProject
  )
  if (readable.error) return { data: null, error: readable.error }
  const { tenantId } = readable.data
  const active = await repository.setReaction({
    id: generateId('reaction'),
    tenantId,
    subjectType: body.subjectType,
    subjectId: body.subjectId,
    emoji: body.emoji,
    userId,
    createdAt: toDbUnixSeconds(nowUnixSeconds()),
    active: body.active,
  })
  const summaries = await summariesFor(
    tenantId,
    body.subjectType,
    [body.subjectId],
    userId
  )
  return {
    data: {
      object: 'projects.reaction',
      subjectType: body.subjectType,
      subjectId: body.subjectId,
      emoji: body.emoji,
      active,
      reactions: summaries.get(body.subjectId) ?? [],
    },
    error: null,
  }
}

/** Removes reactions when their subjects are deleted. */
export function removeForSubjects(
  tenantId: string,
  subjectType: ReactionSubjectType,
  subjectIds: readonly string[]
): Promise<void> {
  return repository.deleteForSubjects(tenantId, subjectType, subjectIds)
}
