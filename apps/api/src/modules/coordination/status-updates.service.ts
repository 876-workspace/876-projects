import { createHash } from 'node:crypto'

import { getError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as collaboration from '../collaboration/index.js'
import * as reactions from '../reactions/index.js'
import type {
  CreateStatusUpdateBody,
  CreateStatusUpdateCommentBody,
  ListPageQuery,
  ListUpdatesQuery,
  UpdateStatusUpdateBody,
} from './coordination.schemas.js'
import {
  canEditProjects,
  type CoordinationViewer,
} from './coordination.viewer.js'
import * as repository from './coordination.repository.js'
import { prisma } from '../../db/index.js'
import { captureProgressSnapshot } from './coordination.progress.js'
import { captureUpdateChanges } from './status-update-change-facts.js'
import type { ServiceResult } from './coordination.service.js'
import {
  serializeStatusUpdate,
  serializeStatusUpdateComment,
  type SerializedStatusUpdate,
  type SerializedStatusUpdateComment,
} from './coordination.serializers.js'
import {
  NO_SIGNAL_HEALTH,
  recordSubjectUpdatePublished,
  resolveSubject,
  resolveSubjectActor,
  setSubjectHealth,
  type CoordinationSubject,
  type CoordinationSubjectType,
} from './coordination.subject.js'
import { tenantFor } from './coordination.tenant.js'

const BODY_LIMIT = 20000

export type Page<T> = {
  items: T[]
  hasMore: boolean
  totalCount: number | null
}
export type Tombstone = { object: string; id: string; deleted: true }

function now() {
  return toDbUnixSeconds(nowUnixSeconds())
}

function requestKey(
  tenantId: string,
  scope: string,
  body: {
    requestId?: string
    authorUserId?: string
    authorExecutionId?: string
  }
) {
  if (!body.requestId) return null
  return createHash('sha256')
    .update(
      JSON.stringify([
        tenantId,
        scope,
        body.authorUserId ?? null,
        body.authorExecutionId ?? null,
        body.requestId,
      ])
    )
    .digest('hex')
}

async function resolveProjectSubject(
  organizationId: string,
  projectRef: string,
  type: CoordinationSubjectType = 'project'
) {
  const tenant = await tenantFor(organizationId)
  if (tenant.error) return { error: tenant.error }
  const resolved = await resolveSubject(tenant.tenantId, type, projectRef)
  if (resolved.error) return { error: resolved.error }
  return { tenantId: tenant.tenantId, subject: resolved.subject }
}

function resolveContent(body: {
  body?: string
  content?: unknown
  contentFormat?: string
}) {
  return collaboration.resolveCommentContent({
    body: body.body,
    content: body.content,
    contentFormat: body.contentFormat,
    maxBodyChars: BODY_LIMIT,
  })
}

export async function listUpdates(
  organizationId: string,
  projectRef: string,
  query: ListUpdatesQuery,
  viewer: CoordinationViewer,
  type: CoordinationSubjectType = 'project'
): Promise<ServiceResult<Page<SerializedStatusUpdate>>> {
  const drafts = query.drafts === 'true'
  if (drafts && !canEditProjects(viewer))
    return {
      data: null,
      error: getError('projects/forbidden', {
        description: 'Listing drafts requires projects.edit.',
      }),
    }
  const ctx = await resolveProjectSubject(organizationId, projectRef, type)
  if (ctx.error) return { data: null, error: ctx.error }
  const limit = Math.min(Math.max(query.limit ?? 25, 1), 100)
  const rows = await repository.listStatusUpdates(
    ctx.tenantId,
    ctx.subject.type,
    ctx.subject.id,
    { limit, startingAfter: query.starting_after, drafts }
  )
  const hasMore = rows.length > limit
  const paged = hasMore ? rows.slice(0, limit) : rows
  const summaries = await reactions.summariesFor(
    ctx.tenantId,
    'status_update',
    paged.map((row) => row.id),
    viewer.userId
  )
  return {
    data: {
      items: paged.map((row) =>
        serializeStatusUpdate(row, summaries.get(row.id))
      ),
      hasMore,
      totalCount: null,
    },
    error: null,
  }
}

export async function retrieveUpdate(
  organizationId: string,
  projectRef: string,
  updateId: string,
  type: CoordinationSubjectType = 'project',
  viewerUserId: string | null = null
): Promise<ServiceResult<SerializedStatusUpdate>> {
  const ctx = await resolveProjectSubject(organizationId, projectRef, type)
  if (ctx.error) return { data: null, error: ctx.error }
  const row = await repository.findStatusUpdate(
    ctx.tenantId,
    ctx.subject.type,
    ctx.subject.id,
    updateId
  )
  if (!row)
    return { data: null, error: getError('projects/status-update-not-found') }
  const summaries = await reactions.summariesFor(
    ctx.tenantId,
    'status_update',
    [row.id],
    viewerUserId
  )
  return {
    data: serializeStatusUpdate(row, summaries.get(row.id)),
    error: null,
  }
}

/** The draft preview does not advance the published comparison window. */
export async function previewUpdateChanges(
  organizationId: string, projectRef: string, type: CoordinationSubjectType = 'project'
) {
  const ctx = await resolveProjectSubject(organizationId, projectRef, type)
  if (ctx.error) return { data: null, error: ctx.error }
  const { tenantId, subject } = ctx
  const [latest, progress] = await Promise.all([
    repository.latestStatusUpdate(prisma, tenantId, subject.type, subject.id),
    captureProgressSnapshot(tenantId, subject),
  ])
  const timestamp = now()
  const asOf = latest?.publishedAt && latest.publishedAt > timestamp ? latest.publishedAt : timestamp
  const { changes } = await captureUpdateChanges(prisma, tenantId, subject, latest, asOf, progress)
  return { data: changes, error: null }
}

export async function createUpdate(
  organizationId: string,
  projectRef: string,
  body: CreateStatusUpdateBody,
  type: CoordinationSubjectType = 'project'
): Promise<ServiceResult<SerializedStatusUpdate>> {
  const ctx = await resolveProjectSubject(organizationId, projectRef, type)
  if (ctx.error) return { data: null, error: ctx.error }
  const { tenantId, subject } = ctx
  const key = requestKey(tenantId, `update:${subject.type}:${subject.id}`, body)
  if (key) {
    const accepted = await repository.findStatusUpdateByRequestKey(key)
    if (accepted) return { data: serializeStatusUpdate(accepted), error: null }
  }

  const content = resolveContent(body)
  if (content.error) return { data: null, error: content.error }
  const actor = await resolveSubjectActor(
    organizationId,
    tenantId,
    subject,
    body
  )
  if (actor.error) return { data: null, error: actor.error }
  // Agent drafts stay unpublished: no snapshot, no health change.
  const publishes = (body.source ?? 'manual') !== 'agent-draft'
  const progress = publishes
    ? await captureProgressSnapshot(tenantId, subject)
    : null
  try {
    const created = await repository.transaction(async (tx) => {
      await repository.lockSubject(tx, tenantId, subject.type, subject.id)
      const latest = publishes
        ? await repository.latestStatusUpdate(tx, tenantId, subject.type, subject.id)
        : null
      const timestamp = now()
      const asOf = latest?.publishedAt && latest.publishedAt > timestamp ? latest.publishedAt : timestamp
      const comparison = publishes
        ? await captureUpdateChanges(tx, tenantId, subject, latest, asOf, progress)
        : null
      const row = await repository.createStatusUpdate(tx, {
        id: generateId('statusUpdate'),
        tenantId,
        subjectType: subject.type,
        subjectId: subject.id,
        health: body.health,
        body: content.data.body,
        contentFormat: content.data.format,
        contentJson:
          content.data.format === 'richdoc' ? content.data.doc : null,
        contentSchemaVersion:
          content.data.format === 'richdoc' ? content.data.doc.version : null,
        source: body.source ?? 'manual',
        actor: actor.data,
        authorUserId: body.authorUserId ?? null,
        authorExecutionId: body.authorExecutionId ?? null,
        progress: comparison
          ? { ...progress, _changeFacts: comparison.changes, _changeCursor: comparison.cursor }
          : null,
        requestKey: key,
        publishedAt: publishes ? asOf : null,
        publishedByUserId: publishes ? (body.authorUserId ?? null) : null,
        createdAt: timestamp,
      })
      if (publishes) {
        await setSubjectHealth(tx, tenantId, subject, body.health)
        await recordSubjectUpdatePublished(
          tx,
          tenantId,
          subject,
          row,
          body.authorUserId ?? null
        )
      }
      return row
    })
    return { data: serializeStatusUpdate(created), error: null }
  } catch (error) {
    if (!key || !repository.isUniqueViolation(error)) throw error
    const accepted = await repository.findStatusUpdateByRequestKey(key)
    if (!accepted) throw error
    return { data: serializeStatusUpdate(accepted), error: null }
  }
}

export async function editUpdate(
  organizationId: string,
  projectRef: string,
  updateId: string,
  body: UpdateStatusUpdateBody,
  type: CoordinationSubjectType = 'project'
): Promise<ServiceResult<SerializedStatusUpdate>> {
  const ctx = await resolveProjectSubject(organizationId, projectRef, type)
  if (ctx.error) return { data: null, error: ctx.error }
  const { tenantId, subject } = ctx
  const editsContent =
    body.body !== undefined ||
    body.content !== undefined ||
    body.contentFormat !== undefined
  const content = editsContent ? resolveContent(body) : null
  if (content?.error) return { data: null, error: content.error }
  const timestamp = now()

  const row = await repository.transaction(async (tx) => {
    await repository.lockSubject(tx, tenantId, subject.type, subject.id)
    const existing = await repository.retrieveStatusUpdate(
      tx,
      tenantId,
      subject.type,
      subject.id,
      updateId
    )
    if (!existing) return null
    const edited = await repository.editStatusUpdate(tx, existing.id, {
      ...(body.health ? { health: body.health } : {}),
      ...(content
        ? {
            body: content.data.body,
            contentFormat: content.data.format,
            contentJson:
              content.data.format === 'richdoc' ? content.data.doc : null,
            contentSchemaVersion:
              content.data.format === 'richdoc'
                ? content.data.doc.version
                : null,
          }
        : {}),
      editedAt: timestamp,
    })
    if (body.health && body.health !== existing.health) {
      const latest = await repository.latestStatusUpdate(
        tx,
        tenantId,
        subject.type,
        subject.id
      )
      if (latest?.id === existing.id)
        await setSubjectHealth(tx, tenantId, subject, body.health)
    }
    return edited
  })
  if (!row)
    return { data: null, error: getError('projects/status-update-not-found') }
  return { data: serializeStatusUpdate(row), error: null }
}

export async function publishUpdate(
  organizationId: string,
  projectRef: string,
  updateId: string,
  publishedByUserId: string | null,
  type: CoordinationSubjectType = 'project'
): Promise<ServiceResult<SerializedStatusUpdate>> {
  const ctx = await resolveProjectSubject(organizationId, projectRef, type)
  if (ctx.error) return { data: null, error: ctx.error }
  const { tenantId, subject } = ctx
  const found = await repository.findStatusUpdate(
    tenantId,
    subject.type,
    subject.id,
    updateId
  )
  if (!found)
    return { data: null, error: getError('projects/status-update-not-found') }
  if (found.publishedAt !== null)
    return { data: serializeStatusUpdate(found), error: null }
  // The snapshot describes the subject when it is published, not when drafted.
  const progress = await captureProgressSnapshot(tenantId, subject)

  const row = await repository.transaction(async (tx) => {
    await repository.lockSubject(tx, tenantId, subject.type, subject.id)
    const existing = await repository.retrieveStatusUpdate(
      tx,
      tenantId,
      subject.type,
      subject.id,
      updateId
    )
    if (!existing) return null
    if (existing.publishedAt !== null) return existing
    const latest = await repository.latestStatusUpdate(
      tx,
      tenantId,
      subject.type,
      subject.id
    )
    const timestamp = now()
    const publishedAt = latest?.publishedAt && latest.publishedAt > timestamp ? latest.publishedAt : timestamp
    const comparison = await captureUpdateChanges(tx, tenantId, subject, latest, publishedAt, progress)
    const published = await repository.publishStatusUpdate(tx, existing.id, {
      publishedAt,
      publishedByUserId,
      progress: { ...progress, _changeFacts: comparison.changes, _changeCursor: comparison.cursor },
    })
    await setSubjectHealth(tx, tenantId, subject, published.health)
    await recordSubjectUpdatePublished(
      tx,
      tenantId,
      subject,
      published,
      publishedByUserId
    )
    return published
  })
  if (!row)
    return { data: null, error: getError('projects/status-update-not-found') }
  return { data: serializeStatusUpdate(row), error: null }
}

export async function removeUpdate(
  organizationId: string,
  projectRef: string,
  updateId: string,
  type: CoordinationSubjectType = 'project'
): Promise<ServiceResult<Tombstone>> {
  const ctx = await resolveProjectSubject(organizationId, projectRef, type)
  if (ctx.error) return { data: null, error: ctx.error }
  const { tenantId, subject } = ctx
  const timestamp = now()

  const removed = await repository.transaction(async (tx) => {
    await repository.lockSubject(tx, tenantId, subject.type, subject.id)
    const existing = await repository.retrieveStatusUpdate(
      tx,
      tenantId,
      subject.type,
      subject.id,
      updateId
    )
    if (!existing) return false
    const latest = await repository.latestStatusUpdate(
      tx,
      tenantId,
      subject.type,
      subject.id
    )
    await repository.softDeleteStatusUpdate(tx, existing.id, timestamp)
    if (latest?.id === existing.id) await restoreHealth(tx, tenantId, subject)
    return true
  })
  if (!removed)
    return { data: null, error: getError('projects/status-update-not-found') }
  const targets = await repository.statusUpdateReactionTargets(tenantId, {
    updateId,
  })
  await reactions.removeForSubjects(tenantId, 'status_update', [updateId])
  await reactions.removeForSubjects(
    tenantId,
    'status_update_comment',
    targets.commentIds
  )
  return {
    data: { object: 'projects.status-update', id: updateId, deleted: true },
    error: null,
  }
}

/** Health follows the newest live Update, or `no-signal` when none remain. */
async function restoreHealth(
  tx: repository.Tx,
  tenantId: string,
  subject: CoordinationSubject
) {
  const previous = await repository.latestStatusUpdate(
    tx,
    tenantId,
    subject.type,
    subject.id
  )
  await setSubjectHealth(
    tx,
    tenantId,
    subject,
    previous?.health ?? NO_SIGNAL_HEALTH
  )
}

export async function listComments(
  organizationId: string,
  projectRef: string,
  updateId: string,
  query: ListPageQuery,
  type: CoordinationSubjectType = 'project',
  viewerUserId: string | null = null
): Promise<ServiceResult<Page<SerializedStatusUpdateComment>>> {
  const found = await retrieveUpdate(organizationId, projectRef, updateId, type)
  if (found.error) return { data: null, error: found.error }
  const limit = Math.min(Math.max(query.limit ?? 25, 1), 100)
  const rows = await repository.listStatusUpdateComments(
    found.data.tenantId,
    updateId,
    { limit, startingAfter: query.starting_after }
  )
  const hasMore = rows.length > limit
  const paged = hasMore ? rows.slice(0, limit) : rows
  const summaries = await reactions.summariesFor(
    found.data.tenantId,
    'status_update_comment',
    paged.map((row) => row.id),
    viewerUserId
  )
  return {
    data: {
      items: paged.map((row) =>
        serializeStatusUpdateComment(row, summaries.get(row.id))
      ),
      hasMore,
      totalCount: null,
    },
    error: null,
  }
}

export async function createComment(
  organizationId: string,
  projectRef: string,
  updateId: string,
  body: CreateStatusUpdateCommentBody,
  type: CoordinationSubjectType = 'project'
): Promise<ServiceResult<SerializedStatusUpdateComment>> {
  const found = await retrieveUpdate(organizationId, projectRef, updateId, type)
  if (found.error) return { data: null, error: found.error }
  const tenantId = found.data.tenantId
  const key = requestKey(tenantId, `comment:${updateId}`, body)
  if (key) {
    const accepted = await repository.findStatusUpdateCommentByRequestKey(key)
    if (accepted)
      return { data: serializeStatusUpdateComment(accepted), error: null }
  }
  const content = resolveContent(body)
  if (content.error) return { data: null, error: content.error }
  if (content.data.format === 'markdown' && !content.data.body.trim())
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'body',
        description: 'A comment requires a body.',
      }),
    }
  const subjectResolved = await resolveSubject(
    tenantId,
    type,
    found.data.subjectId
  )
  if (subjectResolved.error) return { data: null, error: subjectResolved.error }
  const actor = await resolveSubjectActor(
    organizationId,
    tenantId,
    subjectResolved.subject,
    body
  )
  if (actor.error) return { data: null, error: actor.error }
  try {
    const row = await repository.createStatusUpdateComment({
      id: generateId('statusUpdateComment'),
      tenantId,
      updateId,
      body: content.data.body,
      contentFormat: content.data.format,
      contentJson: content.data.format === 'richdoc' ? content.data.doc : null,
      contentSchemaVersion:
        content.data.format === 'richdoc' ? content.data.doc.version : null,
      actor: actor.data,
      authorUserId: body.authorUserId ?? null,
      requestKey: key,
      createdAt: now(),
    })
    return { data: serializeStatusUpdateComment(row), error: null }
  } catch (error) {
    if (!key || !repository.isUniqueViolation(error)) throw error
    const accepted = await repository.findStatusUpdateCommentByRequestKey(key)
    if (!accepted) throw error
    return { data: serializeStatusUpdateComment(accepted), error: null }
  }
}

export async function removeComment(
  organizationId: string,
  projectRef: string,
  updateId: string,
  commentId: string,
  type: CoordinationSubjectType = 'project'
): Promise<ServiceResult<Tombstone>> {
  const found = await retrieveUpdate(organizationId, projectRef, updateId, type)
  if (found.error) return { data: null, error: found.error }
  const comment = await repository.retrieveStatusUpdateComment(
    found.data.tenantId,
    updateId,
    commentId
  )
  if (!comment)
    return {
      data: null,
      error: getError('projects/status-update-comment-not-found'),
    }
  await repository.softDeleteStatusUpdateComment(comment.id, now())
  await reactions.removeForSubjects(
    found.data.tenantId,
    'status_update_comment',
    [comment.id]
  )
  return {
    data: {
      object: 'projects.status-update-comment',
      id: commentId,
      deleted: true,
    },
    error: null,
  }
}
