import { fromDbUnixSeconds } from '../../platform/timestamps.js'
import type { ReactionSummary } from '../reactions/reactions.serializers.js'

export type CommentRow = {
  id: string
  tenantId: string
  issueId: string
  authorUserId: string | null
  actorType?: string | null
  actorId?: string | null
  body: string
  contentFormat: string
  contentJson: unknown
  contentSchemaVersion: number | null
  clientVisible: boolean
  deletedAt: bigint | number | null
  createdAt: bigint | number
  updatedAt: bigint | number
}

export type SerializedComment = {
  object: 'projects.comment'
  id: string
  tenantId: string
  issueId: string
  authorUserId: string | null
  actorType: string | null
  actorId: string | null
  body: string
  contentFormat: string
  content: unknown
  contentSchemaVersion: number | null
  reactions: ReactionSummary[]
  createdAt: number
  updatedAt: number
}

export type SerializedCommentTombstone = {
  object: 'projects.comment'
  id: string
  deleted: true
}

export function serializeComment(
  row: CommentRow,
  reactions: ReactionSummary[] = []
): SerializedComment {
  return {
    object: 'projects.comment',
    id: row.id,
    tenantId: row.tenantId,
    issueId: row.issueId,
    authorUserId: row.authorUserId,
    actorType: row.actorType ?? (row.authorUserId ? 'user' : null),
    actorId: row.actorId ?? row.authorUserId,
    body: row.body,
    contentFormat: row.contentFormat ?? 'markdown',
    content: (row.contentJson as unknown) ?? null,
    contentSchemaVersion: row.contentSchemaVersion ?? null,
    reactions,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}
