import {
  RECORD_ATTACHMENT_MAX_LIST_ENTRIES,
  RECORD_ATTACHMENT_TEXT_WINDOW_BYTES,
  classifyInspectability,
  isInspectableTextContentType,
} from '@876/projects/contracts'

import { getError, type ProjectsError } from '../../http/errors.js'
import * as comments from '../comments/index.js'
import * as issues from '../issues/index.js'
import * as projects from '../projects/index.js'
import * as tenants from '../tenants/index.js'
import * as workStructure from '../work-structure/index.js'
import {
  decodeAttachmentCursor,
  encodeAttachmentCursor,
} from './record-attachments.cursor.js'
import type {
  ListRecordAttachmentsInput,
  ReadRecordAttachmentContentQuery,
  RecordAttachmentResourceTypeInput,
} from './record-attachments.schemas.js'
import {
  serializeRecordAttachment,
  type SerializedCommentAttachmentGroup,
  type SerializedRecordAttachment,
} from './record-attachments.serializers.js'
import {
  createAttachmentStorage,
  type AttachmentScanBudget,
  type AttachmentStorage,
  type LinkWithFile,
} from './record-attachments.storage.js'

/**
 * Maximum Storage HTTP requests issued by one list call. The scan
 * stops with a resumable cursor instead of fanning out further.
 */
export const RECORD_ATTACHMENT_MAX_STORAGE_REQUESTS = 200
/**
 * Wall-clock budget for the Storage scan inside one list call. Kept
 * under the default serverless timeout so exhaustion returns a
 * cursor instead of a killed request.
 */
export const RECORD_ATTACHMENT_SCAN_DEADLINE_MS = 8000
/**
 * Maximum comments scanned for attachments per list call. Decoupled
 * from the entry limit: scanning and emitting are different costs.
 */
export const RECORD_ATTACHMENT_MAX_SCANNED_COMMENTS = 500

const COMMENT_SCAN_PAGE_SIZE = 100

export type RecordAttachmentScanLimits = {
  maxStorageRequests?: number
  scanDeadlineMs?: number
  maxScannedComments?: number
  now?: () => number
}

export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

export type RecordAttachmentTruncation =
  'entry-limit' | 'scan-budget' | 'deadline'

export type RecordAttachmentList = {
  attachments: SerializedRecordAttachment[]
  commentAttachments: SerializedCommentAttachmentGroup[]
  truncated: boolean
  truncationReason: RecordAttachmentTruncation | null
  nextCursor: string | null
  unavailableCount: number
}

export type RecordAttachmentContent = {
  fileId: string
  contentType: string
  /** Total file bytes; `bytes` carries one window of them. */
  sizeBytes: number
  bytes: Buffer
  /** Window start the server actually served (snapped to UTF-8). */
  startOffset: number
}

/**
 * Cuts one UTF-8-safe text window: the start snaps forward past
 * stray continuation bytes (arbitrary client offsets), and the end
 * backs off a split multibyte character, so concatenating every
 * window's bytes reconstructs the source exactly. The window is
 * never empty mid-file, so the resume offset always advances.
 */
export function sliceTextWindow(
  bytes: Buffer,
  offset: number,
  windowBytes: number
): { start: number; end: number } {
  let start = Math.min(Math.max(Math.floor(offset), 0), bytes.length)
  while (start < bytes.length && (bytes[start] & 0xc0) === 0x80) start += 1
  let end = Math.min(start + Math.max(Math.floor(windowBytes), 1), bytes.length)
  if (end < bytes.length) {
    let cut = end
    while (cut > start && (bytes[cut - 1] & 0xc0) === 0x80) cut -= 1
    const lead = bytes[cut - 1]
    const need = lead < 0x80 ? 1 : lead < 0xe0 ? 2 : lead < 0xf0 ? 3 : 4
    if (end - (cut - 1) < need) end = cut - 1
    if (end <= start) {
      // Degenerate window smaller than one character: emit the whole
      // character so the cursor still advances.
      end = Math.min(start + need, bytes.length)
    }
  }
  return { start, end }
}

type ResolvedRecord = {
  resourceType: RecordAttachmentResourceTypeInput
  resourceId: string
  issueId: string | null
}

async function resolveRecord(
  organizationId: string,
  tenantId: string,
  resourceType: RecordAttachmentResourceTypeInput,
  resourceRef: string
): Promise<ServiceResult<ResolvedRecord>> {
  if (resourceType === 'project') {
    const project = await projects.resolveProject(tenantId, resourceRef)
    if (!project)
      return { data: null, error: getError('projects/project-not-found') }
    return {
      data: {
        resourceType,
        resourceId: project.id,
        issueId: null,
      },
      error: null,
    }
  }
  if (resourceType === 'milestone') {
    const milestone = await workStructure.resolveMilestoneById(
      tenantId,
      resourceRef
    )
    if (!milestone)
      return { data: null, error: getError('projects/milestone-not-found') }
    return {
      data: {
        resourceType,
        resourceId: milestone.id,
        issueId: null,
      },
      error: null,
    }
  }
  if (resourceType === 'task-list') {
    const taskList = await workStructure.resolveTaskListById(
      tenantId,
      resourceRef
    )
    if (!taskList)
      return { data: null, error: getError('projects/task-list-not-found') }
    return {
      data: {
        resourceType,
        resourceId: taskList.id,
        issueId: null,
      },
      error: null,
    }
  }
  if (resourceType === 'issue') {
    const issue = await issues.resolveIssue(tenantId, resourceRef)
    if (!issue || issue.deletedAt !== null)
      return { data: null, error: getError('projects/issue-not-found') }
    return {
      data: {
        resourceType,
        resourceId: issue.id,
        issueId: issue.id,
      },
      error: null,
    }
  }
  const comment = await comments.retrieveById(organizationId, resourceRef)
  if (comment.error !== null) return { data: null, error: comment.error }
  return {
    data: {
      resourceType,
      resourceId: comment.data.id,
      issueId: null,
    },
    error: null,
  }
}

type StreamPosition = {
  phase: 'direct' | 'comments'
  afterLink: [number, string] | null
  afterCommentId: string | null
  linkCommentId: string | null
}

export async function list(
  organizationId: string,
  query: ListRecordAttachmentsInput,
  actorUserId: string | null = null,
  storage: AttachmentStorage = createAttachmentStorage(),
  scanLimits: RecordAttachmentScanLimits = {}
): Promise<ServiceResult<RecordAttachmentList>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }

  const resolved = await resolveRecord(
    organizationId,
    tenant.id,
    query.resourceType,
    query.resourceId
  )
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const record = resolved.data

  const includeComments = query.includeComments === true
  const limit = Math.min(
    Math.max(query.limit ?? RECORD_ATTACHMENT_MAX_LIST_ENTRIES, 1),
    RECORD_ATTACHMENT_MAX_LIST_ENTRIES
  )

  const incoming: StreamPosition = {
    phase: 'direct',
    afterLink: null,
    afterCommentId: null,
    linkCommentId: null,
  }
  if (query.cursor !== undefined) {
    const decoded = decodeAttachmentCursor(query.cursor)
    if (
      decoded === null ||
      decoded.resourceType !== record.resourceType ||
      decoded.resourceId !== record.resourceId ||
      decoded.includeComments !== includeComments
    )
      return { data: null, error: getError('invalid_cursor') }
    incoming.phase = decoded.phase
    incoming.afterLink = decoded.afterLink
    incoming.afterCommentId = decoded.comment?.afterCommentId ?? null
    incoming.linkCommentId = decoded.comment?.linkCommentId ?? null
  }

  const now = scanLimits.now ?? Date.now
  const budget: AttachmentScanBudget = {
    maxRequests:
      scanLimits.maxStorageRequests ?? RECORD_ATTACHMENT_MAX_STORAGE_REQUESTS,
    deadlineAt:
      now() + (scanLimits.scanDeadlineMs ?? RECORD_ATTACHMENT_SCAN_DEADLINE_MS),
    spentRequests: 0,
  }
  const maxScanned =
    scanLimits.maxScannedComments ?? RECORD_ATTACHMENT_MAX_SCANNED_COMMENTS

  const attachments: SerializedRecordAttachment[] = []
  const commentAttachments: SerializedCommentAttachmentGroup[] = []
  let unavailableCount = 0
  let emitted = 0
  // Last processed link this call. Processing advances past unavailable
  // files too, so the cursor never replays them.
  let lastLink: { createdAt: number; linkId: string } | null = null
  let lastCommentId: string | null = null
  const scannedComments: string[] = []

  const samePosition = (position: StreamPosition): boolean =>
    position.phase === incoming.phase &&
    position.afterCommentId === incoming.afterCommentId &&
    position.linkCommentId === incoming.linkCommentId &&
    ((position.afterLink === null && incoming.afterLink === null) ||
      (position.afterLink !== null &&
        incoming.afterLink !== null &&
        position.afterLink[0] === incoming.afterLink[0] &&
        position.afterLink[1] === incoming.afterLink[1]))

  const finishComplete = (): ServiceResult<RecordAttachmentList> => ({
    data: {
      attachments,
      commentAttachments,
      truncated: false,
      truncationReason: null,
      nextCursor: null,
      unavailableCount,
    },
    error: null,
  })

  const finishTruncated = (
    reason: RecordAttachmentTruncation,
    position: StreamPosition
  ): ServiceResult<RecordAttachmentList> => {
    // A cursor that makes no progress would livelock the agent; that is
    // a server-side budget failure, never a continuation.
    if (samePosition(position))
      return { data: null, error: getError('projects/internal-error') }
    return {
      data: {
        attachments,
        commentAttachments,
        truncated: true,
        truncationReason: reason,
        nextCursor: encodeAttachmentCursor({
          v: 1,
          resourceType: record.resourceType,
          resourceId: record.resourceId,
          includeComments,
          phase: position.phase,
          afterLink: position.afterLink,
          comment:
            position.afterCommentId === null && position.linkCommentId === null
              ? null
              : {
                  afterCommentId: position.afterCommentId,
                  linkCommentId: position.linkCommentId,
                },
        }),
        unavailableCount,
      },
      error: null,
    }
  }

  const commentsPosition = (): StreamPosition => {
    if (lastLink !== null && lastCommentId !== null) {
      const index = scannedComments.indexOf(lastCommentId)
      return {
        phase: 'comments',
        afterLink: [lastLink.createdAt, lastLink.linkId],
        afterCommentId:
          index <= 0 ? incoming.afterCommentId : scannedComments[index - 1],
        linkCommentId: lastCommentId,
      }
    }
    const lastScanned =
      scannedComments.length > 0
        ? scannedComments[scannedComments.length - 1]
        : null
    return {
      phase: 'comments',
      afterLink: null,
      afterCommentId: lastScanned ?? incoming.afterCommentId,
      linkCommentId: null,
    }
  }

  const afterPosition =
    (after: [number, string]) =>
    (entry: LinkWithFile): boolean =>
      entry.link.createdAt > after[0] ||
      (entry.link.createdAt === after[0] && entry.link.id > after[1])

  const directPosition = (): StreamPosition => ({
    phase: 'direct',
    afterLink:
      lastLink === null
        ? incoming.afterLink
        : [lastLink.createdAt, lastLink.linkId],
    afterCommentId: null,
    linkCommentId: null,
  })

  let phase = incoming.phase
  let pendingAfterLink = incoming.afterLink
  let pendingLinkCommentId = incoming.linkCommentId

  if (phase === 'direct') {
    const fetched = await storage.listLinksForResources({
      organizationId,
      actorUserId,
      resourceType: record.resourceType,
      resourceIds: [record.resourceId],
      budget,
    })
    if (fetched.error !== null)
      return {
        data: null,
        error: getError('projects/record-attachment-unavailable'),
      }
    let links = fetched.data.byResource.get(record.resourceId) ?? []
    if (pendingAfterLink !== null)
      links = links.filter(afterPosition(pendingAfterLink))
    for (const entry of links) {
      if (emitted >= limit)
        return finishTruncated('entry-limit', directPosition())
      if (entry.file === null) unavailableCount += 1
      else {
        attachments.push(
          serializeRecordAttachment({
            linkId: entry.link.id,
            resourceType: record.resourceType,
            resourceId: record.resourceId,
            addedByUserId: entry.link.createdBy,
            linkCreatedAt: entry.link.createdAt,
            file: entry.file,
          })
        )
        emitted += 1
      }
      lastLink = { createdAt: entry.link.createdAt, linkId: entry.link.id }
    }
    if (fetched.data.exhausted !== null)
      return finishTruncated(fetched.data.exhausted, directPosition())
    phase = 'comments'
    pendingAfterLink = null
    pendingLinkCommentId = null
  }

  if (includeComments && record.issueId !== null) {
    if (emitted >= limit)
      return finishTruncated('entry-limit', {
        phase: 'comments',
        afterLink: incoming.phase === 'direct' ? null : incoming.afterLink,
        afterCommentId: incoming.afterCommentId,
        linkCommentId:
          incoming.phase === 'direct' ? null : incoming.linkCommentId,
      })
    let cursor = incoming.afterCommentId ?? undefined
    let scanned = 0
    // Last comment provably fully scanned: only complete fetches
    // advance this, so an exhausted fetch replays instead of skipping.
    let completeThrough: string | null = incoming.afterCommentId
    for (;;) {
      const page = await comments.list(organizationId, record.issueId, {
        limit: COMMENT_SCAN_PAGE_SIZE,
        ...(cursor !== undefined ? { starting_after: cursor } : {}),
      })
      if (page.error !== null) return { data: null, error: page.error }
      if (page.data.items.length === 0) break
      const ids = page.data.items.map((item) => item.id)
      const remaining = maxScanned - scanned
      if (remaining <= 0)
        return finishTruncated('scan-budget', commentsPosition())
      const batch = ids.slice(0, remaining)
      const fetched = await storage.listLinksForResources({
        organizationId,
        actorUserId,
        resourceType: 'comment',
        resourceIds: batch,
        budget,
      })
      if (fetched.error !== null)
        return {
          data: null,
          error: getError('projects/record-attachment-unavailable'),
        }
      for (const commentId of batch) {
        scanned += 1
        scannedComments.push(commentId)
        let links = fetched.data.byResource.get(commentId) ?? []
        // The skip belongs to the resume target only, matched by id:
        // a deleted target simply never matches, and its successor's
        // links were never emitted.
        if (pendingAfterLink !== null && commentId === pendingLinkCommentId) {
          links = links.filter(afterPosition(pendingAfterLink))
          pendingAfterLink = null
          pendingLinkCommentId = null
        }
        const group: SerializedRecordAttachment[] = []
        for (const entry of links) {
          if (emitted >= limit) {
            if (group.length > 0)
              commentAttachments.push({ commentId, attachments: group })
            return finishTruncated('entry-limit', commentsPosition())
          }
          if (entry.file === null) unavailableCount += 1
          else {
            group.push(
              serializeRecordAttachment({
                linkId: entry.link.id,
                resourceType: 'comment',
                resourceId: commentId,
                addedByUserId: entry.link.createdBy,
                linkCreatedAt: entry.link.createdAt,
                file: entry.file,
              })
            )
            emitted += 1
          }
          lastLink = { createdAt: entry.link.createdAt, linkId: entry.link.id }
          lastCommentId = commentId
        }
        if (group.length > 0)
          commentAttachments.push({ commentId, attachments: group })
      }
      if (fetched.data.exhausted !== null) {
        if (lastLink !== null && lastCommentId !== null)
          return finishTruncated(fetched.data.exhausted, commentsPosition())
        // No link processed. Provably complete comments may move the
        // boundary; otherwise the incoming position holds and the
        // guard fails loudly instead of skipping unfetched links.
        if (completeThrough !== incoming.afterCommentId)
          return finishTruncated(fetched.data.exhausted, {
            phase: 'comments',
            afterLink: null,
            afterCommentId: completeThrough,
            linkCommentId: null,
          })
        return finishTruncated(fetched.data.exhausted, {
          phase: 'comments',
          afterLink: incoming.phase === 'direct' ? null : incoming.afterLink,
          afterCommentId: incoming.afterCommentId,
          linkCommentId:
            incoming.phase === 'direct' ? null : incoming.linkCommentId,
        })
      }
      completeThrough = batch[batch.length - 1]
      if (batch.length < ids.length)
        return finishTruncated('scan-budget', commentsPosition())
      if (!page.data.hasMore) break
      cursor = ids[ids.length - 1]
      if (!cursor) break
    }
  }

  return finishComplete()
}

export async function readContent(
  organizationId: string,
  fileId: string,
  query: ReadRecordAttachmentContentQuery,
  actorUserId: string | null = null,
  storage: AttachmentStorage = createAttachmentStorage()
): Promise<ServiceResult<RecordAttachmentContent>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }

  const resolved = await resolveRecord(
    organizationId,
    tenant.id,
    query.resourceType,
    query.resourceId
  )
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const record = resolved.data

  const links = await storage.listLinks({
    organizationId,
    actorUserId,
    resourceType: record.resourceType,
    resourceId: record.resourceId,
  })
  if (links.error !== null)
    return {
      data: null,
      error: getError('projects/record-attachment-unavailable'),
    }
  if (!links.data.some((link) => link.fileId === fileId))
    return {
      data: null,
      error: getError('projects/record-attachment-not-found'),
    }

  const file = await storage.retrieveFile({
    organizationId,
    actorUserId,
    fileId,
  })
  if (file.error !== null)
    return {
      data: null,
      error: getError('projects/record-attachment-unavailable'),
    }
  // Classify from metadata before any signed URL or byte stream exists:
  // rejected files never download.
  const inspectability = classifyInspectability(
    file.data.contentType,
    file.data.sizeBytes,
    file.data.status
  )
  if (inspectability === 'not-ready')
    return {
      data: null,
      error: getError('projects/record-attachment-not-ready'),
    }
  if (inspectability === 'unavailable')
    return {
      data: null,
      error: getError('projects/record-attachment-unavailable'),
    }
  if (inspectability === 'too-large')
    return {
      data: null,
      error: getError('projects/record-attachment-too-large'),
    }
  if (inspectability === 'unsupported-type')
    return {
      data: null,
      error: getError('projects/record-attachment-unsupported-type'),
    }

  const bytes = await storage.readBytes({
    organizationId,
    actorUserId,
    fileId,
  })
  if (bytes.error !== null)
    return { data: null, error: getError(bytes.error.code) }

  // Text returns one bounded window per call; every other inspectable
  // type is atomic and ignores the offset.
  if (!isInspectableTextContentType(file.data.contentType))
    return {
      data: {
        fileId: file.data.id,
        contentType: file.data.contentType,
        sizeBytes: bytes.data.byteLength,
        bytes: bytes.data,
        startOffset: 0,
      },
      error: null,
    }
  const { start, end } = sliceTextWindow(
    bytes.data,
    query.offset ?? 0,
    RECORD_ATTACHMENT_TEXT_WINDOW_BYTES
  )
  return {
    data: {
      fileId: file.data.id,
      contentType: file.data.contentType,
      sizeBytes: bytes.data.byteLength,
      bytes: bytes.data.subarray(start, end),
      startOffset: start,
    },
    error: null,
  }
}
