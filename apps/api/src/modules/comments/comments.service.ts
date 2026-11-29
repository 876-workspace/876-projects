import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { getLogger } from '../../platform/logger.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as collaboration from '../collaboration/index.js'
import { syncCommentOutbound } from '../external-work-items/index.js'
import * as issues from '../issues/index.js'
import * as reactions from '../reactions/index.js'
import * as tenants from '../tenants/index.js'
import * as repository from './comments.repository.js'
import type {
  CreateCommentBody,
  ListCommentsQuery,
  UpdateCommentBody,
} from './comments.schemas.js'
import {
  serializeComment,
  type SerializedComment,
  type SerializedCommentTombstone,
} from './comments.serializers.js'

export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

export type PaginatedComments = {
  items: SerializedComment[]
  hasMore: boolean
  totalCount: number | null
}

async function resolveTenant(organizationId: string) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { tenant: null, error: getError('projects/tenant-not-found') }
  return { tenant, error: null }
}

async function resolveIssue(tenantId: string, issueRef: string) {
  const issue = await issues.resolveIssue(tenantId, issueRef)
  if (!issue || issue.deletedAt !== null)
    return { issue: null, error: getError('projects/issue-not-found') }
  return { issue, error: null }
}

export async function list(
  organizationId: string,
  issueRef: string,
  query: ListCommentsQuery,
  viewerUserId: string | null = null
): Promise<ServiceResult<PaginatedComments>> {
  const tenantResolution = await resolveTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenant = tenantResolution.tenant

  const issueResolution = await resolveIssue(tenant.id, issueRef)
  if (issueResolution.error !== null)
    return { data: null, error: issueResolution.error }
  const issue = issueResolution.issue

  const limit = Math.min(Math.max(query.limit ?? 25, 1), 100)
  const rows = await repository.list(issue.id, {
    order: query.order,
    limit,
    startingAfter: query.starting_after,
    endingBefore: query.ending_before,
  })
  const hasMore = rows.length > limit
  const pagedRows = hasMore ? rows.slice(0, limit) : rows
  const totalCount = await repository.count(issue.id)
  const summaries = await reactions.summariesFor(
    tenant.id,
    'issue_comment',
    pagedRows.map((row) => row.id),
    viewerUserId
  )

  return {
    data: {
      items: pagedRows.map((row) =>
        serializeComment(row, summaries.get(row.id))
      ),
      hasMore,
      totalCount,
    },
    error: null,
  }
}

export async function retrieve(
  organizationId: string,
  issueRef: string,
  commentId: string,
  viewerUserId: string | null = null
): Promise<ServiceResult<SerializedComment>> {
  const tenantResolution = await resolveTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const issueResolution = await resolveIssue(
    tenantResolution.tenant.id,
    issueRef
  )
  if (issueResolution.error !== null)
    return { data: null, error: issueResolution.error }

  const row = await repository.retrieve(issueResolution.issue.id, commentId)
  if (!row) return { data: null, error: getError('projects/comment-not-found') }
  const summaries = await reactions.summariesFor(
    tenantResolution.tenant.id,
    'issue_comment',
    [row.id],
    viewerUserId
  )
  return { data: serializeComment(row, summaries.get(row.id)), error: null }
}

export async function retrieveById(
  organizationId: string,
  commentId: string
): Promise<ServiceResult<SerializedComment>> {
  const tenantResolution = await resolveTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenant = tenantResolution.tenant

  const row = await repository.retrieveById(tenant.id, commentId)
  if (!row) return { data: null, error: getError('projects/comment-not-found') }
  const issueResolution = await resolveIssue(tenant.id, row.issueId)
  if (issueResolution.error !== null)
    return { data: null, error: getError('projects/comment-not-found') }

  return { data: serializeComment(row), error: null }
}

/**
 * The human who owns an agent's work: the user who created the agent's Run.
 * Agent comments carry this owner the same way agent-created Issues do, so a
 * comment written without a configured user still has an accountable person.
 */
async function agentOwnerUserId(
  organizationId: string,
  actor: { type: 'user' | 'agent' | 'system'; id?: string | null } | undefined
): Promise<string | null> {
  if (actor?.type !== 'agent' || !actor.id?.startsWith('agex_')) return null
  try {
    const delivery = await import('../delivery/index.js')
    const execution = await delivery.retrieveExecution(organizationId, actor.id)
    if (execution.error) return null
    const run = await delivery.retrieveRun(organizationId, execution.data.runId)
    if (run.error) return null
    return run.data.createdByUserId ?? null
  } catch (error) {
    getLogger('comments').warn(
      { error, executionId: actor.id },
      'Agent comment owner lookup failed'
    )
    return null
  }
}

export async function create(
  organizationId: string,
  issueRef: string,
  body: CreateCommentBody,
  actor?: { type: 'user' | 'agent' | 'system'; id?: string | null }
): Promise<ServiceResult<SerializedComment>> {
  const tenantResolution = await resolveTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenant = tenantResolution.tenant

  const issueResolution = await resolveIssue(tenant.id, issueRef)
  if (issueResolution.error !== null)
    return { data: null, error: issueResolution.error }
  const issue = issueResolution.issue

  const content = collaboration.resolveCommentContent({
    body: body.body,
    content: body.content,
    contentFormat: body.contentFormat,
    maxBodyChars: 10000,
  })
  if (content.error) return { data: null, error: content.error }
  if (content.data.format === 'markdown' && !body.body) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'body',
        description: 'A Markdown comment requires a body.',
      }),
    }
  }

  const authorUserId =
    body.authorUserId ?? (await agentOwnerUserId(organizationId, actor))
  body = authorUserId ? { ...body, authorUserId } : body

  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  const created = await repository.create({
    id: generateId('comment'),
    tenantId: tenant.id,
    issueId: issue.id,
    authorUserId: body.authorUserId ?? null,
    actorType: actor?.type ?? (body.authorUserId ? 'user' : null),
    actorId: actor?.id ?? body.authorUserId ?? null,
    body: content.data.body,
    contentFormat: content.data.format,
    contentJson: content.data.format === 'richdoc' ? content.data.doc : null,
    contentSchemaVersion:
      content.data.format === 'richdoc' ? content.data.doc.version : null,
    createdAt: timestamp,
    updatedAt: timestamp,
  })

  const mentioned = collaboration.commentMentionedUserIds(
    content.data,
    body.authorUserId ?? null
  )
  await collaboration.ensureFollowsForTenant(tenant.id, [
    ...(body.authorUserId
      ? [
          {
            subjectType: 'work-item',
            subjectId: issue.id,
            userId: body.authorUserId,
          },
        ]
      : []),
    ...mentioned.map((userId) => ({
      subjectType: 'work-item' as const,
      subjectId: issue.id,
      userId,
    })),
  ])
  await collaboration.notifyMentionedUsers({
    tenantId: tenant.id,
    userIds: mentioned,
    subjectType: 'work-item',
    subjectId: issue.id,
    title: `You were mentioned in ${issue.identifier}`,
  })

  if (actor?.type !== 'agent') {
    await syncCommentOutbound(tenant.id, created.id).catch((error: unknown) =>
      getLogger('comments').warn(
        { error, commentId: created.id },
        'GitHub outbound comment sync failed'
      )
    )
  }

  return { data: serializeComment(created), error: null }
}

export async function update(
  organizationId: string,
  issueRef: string,
  commentId: string,
  body: UpdateCommentBody
): Promise<ServiceResult<SerializedComment>> {
  const tenantResolution = await resolveTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const issueResolution = await resolveIssue(
    tenantResolution.tenant.id,
    issueRef
  )
  if (issueResolution.error !== null)
    return { data: null, error: issueResolution.error }

  const existing = await repository.retrieve(
    issueResolution.issue.id,
    commentId
  )
  if (!existing)
    return { data: null, error: getError('projects/comment-not-found') }

  const content = collaboration.resolveCommentContent({
    body: body.body,
    content: body.content,
    contentFormat: body.contentFormat,
    maxBodyChars: 10000,
  })
  if (content.error) return { data: null, error: content.error }
  if (content.data.format === 'markdown' && !body.body) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'body',
        description: 'A Markdown comment requires a body.',
      }),
    }
  }

  const updated = await repository.update(commentId, {
    body: content.data.body,
    contentFormat: content.data.format,
    contentJson: content.data.format === 'richdoc' ? content.data.doc : null,
    contentSchemaVersion:
      content.data.format === 'richdoc' ? content.data.doc.version : null,
    updatedAt: toDbUnixSeconds(nowUnixSeconds()),
  })

  // Notify only newly added mentions: removed and carried-over identities
  // were already notified (or deliberately unmentioned) on a prior write.
  const before = new Set(
    collaboration.storedCommentMentionedUserIds(existing, existing.authorUserId)
  )
  const added = collaboration
    .commentMentionedUserIds(content.data, existing.authorUserId)
    .filter((userId) => !before.has(userId))
  if (added.length > 0) {
    await collaboration.ensureFollowsForTenant(
      tenantResolution.tenant.id,
      added.map((userId) => ({
        subjectType: 'work-item',
        subjectId: issueResolution.issue.id,
        userId,
      }))
    )
    await collaboration.notifyMentionedUsers({
      tenantId: tenantResolution.tenant.id,
      userIds: added,
      subjectType: 'work-item',
      subjectId: issueResolution.issue.id,
      title: `You were mentioned in ${issueResolution.issue.identifier}`,
    })
  }

  await syncCommentOutbound(tenantResolution.tenant.id, updated.id).catch(
    (error: unknown) =>
      getLogger('comments').warn(
        { error, commentId: updated.id },
        'GitHub outbound comment sync failed'
      )
  )

  return { data: serializeComment(updated), error: null }
}

export async function remove(
  organizationId: string,
  issueRef: string,
  commentId: string
): Promise<ServiceResult<SerializedCommentTombstone>> {
  const tenantResolution = await resolveTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const issueResolution = await resolveIssue(
    tenantResolution.tenant.id,
    issueRef
  )
  if (issueResolution.error !== null)
    return { data: null, error: issueResolution.error }

  const existing = await repository.retrieve(
    issueResolution.issue.id,
    commentId
  )
  if (!existing)
    return { data: null, error: getError('projects/comment-not-found') }

  if (process.env.DELETION_MODE === 'hard')
    await repository.hardDelete(commentId)
  else await repository.softDelete(commentId, toDbUnixSeconds(nowUnixSeconds()))
  await reactions.removeForSubjects(
    tenantResolution.tenant.id,
    'issue_comment',
    [commentId]
  )

  return {
    data: {
      object: 'projects.comment',
      id: commentId,
      deleted: true,
    },
    error: null,
  }
}

export async function listVisibleComments(
  organizationId: string,
  issueRef: string
): Promise<ServiceResult<SerializedComment[]>> {
  const tenantResolution = await resolveTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }

  const issueResolution = await resolveIssue(
    tenantResolution.tenant.id,
    issueRef
  )
  if (issueResolution.error !== null)
    return { data: null, error: issueResolution.error }

  const limit = 100
  const rows = await repository.list(issueResolution.issue.id, { limit })
  return {
    data: rows
      .filter((row) => row.clientVisible)
      .map((row) => serializeComment(row)),
    error: null,
  }
}

export async function setCommentVisibility(
  organizationId: string,
  issueRef: string,
  commentId: string,
  clientVisible: boolean
): Promise<
  ServiceResult<{ object: string; id: string; clientVisible: boolean }>
> {
  const tenantResolution = await resolveTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const issueResolution = await resolveIssue(
    tenantResolution.tenant.id,
    issueRef
  )
  if (issueResolution.error !== null)
    return { data: null, error: issueResolution.error }

  const existing = await repository.retrieve(
    issueResolution.issue.id,
    commentId
  )
  if (!existing)
    return { data: null, error: getError('projects/comment-not-found') }

  const updated = await repository.setCommentVisibility(
    existing.id,
    clientVisible,
    toDbUnixSeconds(nowUnixSeconds())
  )
  return {
    data: {
      object: 'projects.comment',
      id: updated.id,
      clientVisible: updated.clientVisible,
    },
    error: null,
  }
}
