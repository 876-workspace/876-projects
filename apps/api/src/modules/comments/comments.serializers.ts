import { fromDbUnixSeconds } from '../../platform/timestamps.js'
import type { ReactionSummary } from '../reactions/reactions.serializers.js'
import { richContentVersion } from '../../platform/rich-content.js'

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
  clientVisible: boolean
  importAttribution?: unknown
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
  /** Historical author of a comment imported from another tool; null for native comments. */
  importedFrom: ImportedFrom | null
  createdAt: number
  updatedAt: number
}

export type ImportedFrom = {
  provider: string
  label: string
  authorName: string | null
  authorEmail: string | null
  matchedUserId: string | null
  originalCreatedAt: number | null
}

export type SerializedCommentTombstone = {
  object: 'projects.comment'
  id: string
  deleted: true
}

function parseImportedFrom(value: unknown): ImportedFrom | null {
  if (typeof value !== 'object' || value === null) return null
  const record = value as Record<string, unknown>
  if (typeof record.provider !== 'string') return null
  const text = (key: string) =>
    typeof record[key] === 'string' ? (record[key] as string) : null
  return {
    provider: record.provider,
    label: record.provider === 'linear' ? 'Imported from Linear' : 'Imported',
    authorName: text('authorName'),
    authorEmail: text('authorEmail'),
    matchedUserId: text('matchedUserId'),
    originalCreatedAt:
      typeof record.originalCreatedAt === 'number'
        ? record.originalCreatedAt
        : null,
  }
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
    contentSchemaVersion: richContentVersion(row.contentJson),
    reactions,
    importedFrom: parseImportedFrom(row.importAttribution),
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}
