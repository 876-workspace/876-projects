import type {
  ResourcePin,
  SavedView,
  StatusUpdate,
  StatusUpdateComment,
} from '../../db/generated/prisma/client.js'
import { updateChangeFactsSchema } from '@876/projects/contracts'
import { fromDbUnixSeconds } from '../../platform/timestamps.js'
import type { ReactionSummary } from '../reactions/reactions.serializers.js'
import type { SerializedAttachmentLink } from '../portal/attachment-links.serializers.js'

const asRecord = (value: unknown) =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null

export function serializeStatusUpdate(
  row: StatusUpdate,
  reactions: ReactionSummary[] = []
) {
  const { _changeCursor, _changeFacts, ...progress } = asRecord(row.progress) ?? {}
  const changes = updateChangeFactsSchema.safeParse(_changeFacts)
  return {
    object: 'projects.status-update' as const,
    id: row.id,
    tenantId: row.tenantId,
    subjectType: row.subjectType as 'project' | 'initiative',
    subjectId: row.subjectId,
    health: row.health as 'on-track' | 'at-risk' | 'off-track',
    body: row.body,
    contentFormat: row.contentFormat as 'markdown' | 'richdoc',
    content: row.contentJson ?? null,
    source: row.source as 'manual' | 'agent-draft' | 'automation',
    actor: asRecord(row.actor),
    authorUserId: row.authorUserId,
    authorExecutionId: row.authorExecutionId,
    progress: typeof progress.schemaVersion === 'number'
      ? progress as { schemaVersion: number } : null,
    ...(changes.success ? { changeFacts: changes.data } : {}),
    publishedAt:
      row.publishedAt === null ? null : fromDbUnixSeconds(row.publishedAt),
    publishedByUserId: row.publishedByUserId,
    revision: row.revision,
    editedAt: row.editedAt === null ? null : fromDbUnixSeconds(row.editedAt),
    reactions,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}
export type SerializedStatusUpdate = ReturnType<typeof serializeStatusUpdate>

export function serializeStatusUpdateComment(
  row: StatusUpdateComment,
  reactions: ReactionSummary[] = []
) {
  return {
    object: 'projects.status-update-comment' as const,
    id: row.id,
    tenantId: row.tenantId,
    updateId: row.updateId,
    body: row.body,
    contentFormat: row.contentFormat as 'markdown' | 'richdoc',
    content: row.contentJson ?? null,
    actor: asRecord(row.actor),
    authorUserId: row.authorUserId,
    reactions,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}
export type SerializedStatusUpdateComment = ReturnType<
  typeof serializeStatusUpdateComment
>

export function serializeResourcePin(row: ResourcePin) {
  return {
    object: 'projects.resource-pin' as const,
    id: row.id,
    tenantId: row.tenantId,
    subjectType: row.subjectType as 'project' | 'initiative',
    subjectId: row.subjectId,
    kind: row.kind as 'internal' | 'external-link',
    title: row.title,
    url: row.url,
    target:
      row.targetType && row.targetId
        ? {
            type: row.targetType as
              'issue' | 'goal' | 'project' | 'plan' | 'software-entity',
            id: row.targetId,
          }
        : null,
    position: row.position,
    readOnly: false,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}
export type SerializedResourcePin = Omit<
  ReturnType<typeof serializeResourcePin>,
  'kind'
> & { kind: 'internal' | 'external-link' | 'attachment' }

/** Project-level AttachmentLink surfaced as a read-only pin; never copied. */
export function serializeAttachmentPin(
  link: SerializedAttachmentLink,
  position: number
): SerializedResourcePin {
  return {
    object: 'projects.resource-pin',
    id: link.id,
    tenantId: link.tenantId,
    subjectType: 'project',
    subjectId: link.projectId,
    kind: 'attachment',
    title: link.name ?? link.url,
    url: link.url,
    target: null,
    position,
    readOnly: true,
    createdAt: link.createdAt,
    updatedAt: link.updatedAt,
  }
}

export function serializeSavedView(row: SavedView) {
  return {
    object: 'projects.saved-view' as const,
    id: row.id,
    tenantId: row.tenantId,
    subjectType: row.subjectType as
      'issue' | 'project' | 'initiative' | 'report' | 'dashboard',
    scopeType: row.scopeType as 'tenant' | 'project' | 'initiative' | 'team',
    scopeId: row.scopeId,
    name: row.name,
    description: row.description,
    filters: row.filters,
    display: (asRecord(row.display) ?? {}) as Record<string, unknown>,
    position: row.position,
    visibility: row.visibility as 'personal' | 'shared',
    ownerUserId: row.ownerUserId,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}
export type SerializedSavedView = ReturnType<typeof serializeSavedView>
