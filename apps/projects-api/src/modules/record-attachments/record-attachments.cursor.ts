import type { RecordAttachmentResourceTypeInput } from './record-attachments.schemas.js'

/**
 * Opaque, versioned resume position for the attachment discovery
 * stream (direct record links, then each comment's links in order).
 * Agents treat the encoded form as an opaque string; every field is
 * validated on decode and the request binding (resource, record,
 * includeComments) is re-checked by the service on each use.
 */
export type AttachmentCursorV1 = {
  v: 1
  resourceType: RecordAttachmentResourceTypeInput
  /** Resolved record id, so equivalent refs share cursors. */
  resourceId: string
  includeComments: boolean
  phase: 'direct' | 'comments'
  /** Last processed link (createdAt millis, link id), exclusive. */
  afterLink: [createdAt: number, linkId: string] | null
  /**
   * Exclusive comment boundary plus the owner of `afterLink`. The skip
   * applies to the owner's links only, so deleting the resume target
   * between pages cannot silently drop another comment's links. A null
   * boundary scans from the first comment.
   */
  comment: {
    afterCommentId: string | null
    linkCommentId: string | null
  } | null
}

const RESOURCE_TYPES: RecordAttachmentResourceTypeInput[] = [
  'project',
  'milestone',
  'task-list',
  'issue',
  'comment',
]

export function encodeAttachmentCursor(cursor: AttachmentCursorV1): string {
  return Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url')
}

function isAfterLink(value: unknown): value is [number, string] {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    typeof value[0] === 'number' &&
    Number.isFinite(value[0]) &&
    typeof value[1] === 'string' &&
    value[1].length > 0
  )
}

export function decodeAttachmentCursor(raw: string): AttachmentCursorV1 | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'))
  } catch {
    return null
  }
  if (typeof parsed !== 'object' || parsed === null) return null
  const value = parsed as Record<string, unknown>
  if (value.v !== 1) return null
  if (
    typeof value.resourceType !== 'string' ||
    !RESOURCE_TYPES.includes(
      value.resourceType as RecordAttachmentResourceTypeInput
    )
  )
    return null
  if (typeof value.resourceId !== 'string' || value.resourceId.length === 0)
    return null
  if (typeof value.includeComments !== 'boolean') return null
  if (value.phase !== 'direct' && value.phase !== 'comments') return null
  if (value.afterLink !== null && !isAfterLink(value.afterLink)) return null
  if (value.comment !== null) {
    if (typeof value.comment !== 'object' || value.comment === null) return null
    const comment = value.comment as Record<string, unknown>
    if (
      comment.afterCommentId !== null &&
      (typeof comment.afterCommentId !== 'string' ||
        comment.afterCommentId.length === 0)
    )
      return null
    if (
      comment.linkCommentId !== null &&
      (typeof comment.linkCommentId !== 'string' ||
        comment.linkCommentId.length === 0)
    )
      return null
  }
  const afterLink = value.afterLink as [number, string] | null
  const comment = value.comment as {
    afterCommentId: string | null
    linkCommentId: string | null
  } | null
  if (value.phase === 'direct') {
    // Direct-phase cursors never carry a comment boundary.
    if (comment !== null) return null
  } else if (comment === null) {
    // A boundary-less comments cursor starts the phase whole.
    if (afterLink !== null) return null
  } else if ((afterLink === null) !== (comment.linkCommentId === null)) {
    // The link skip and its owner travel together.
    return null
  }
  return {
    v: 1,
    resourceType: value.resourceType as RecordAttachmentResourceTypeInput,
    resourceId: value.resourceId,
    includeComments: value.includeComments,
    phase: value.phase,
    afterLink,
    comment,
  }
}
