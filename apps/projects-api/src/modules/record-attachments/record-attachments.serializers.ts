import type { StoredAttachmentFile } from './record-attachments.storage.js'
import type { RecordAttachmentResourceTypeInput } from './record-attachments.schemas.js'

export type SerializedRecordAttachment = {
  object: 'projects.record-attachment'
  linkId: string
  fileId: string
  resourceType: RecordAttachmentResourceTypeInput
  resourceId: string
  name: string
  contentType: string
  sizeBytes: number
  status: StoredAttachmentFile['status']
  addedByUserId: string | null
  createdAt: number
}

export type SerializedCommentAttachmentGroup = {
  commentId: string
  attachments: SerializedRecordAttachment[]
}

export function serializeRecordAttachment(input: {
  linkId: string
  resourceType: RecordAttachmentResourceTypeInput
  resourceId: string
  addedByUserId: string | null
  linkCreatedAt: number
  file: StoredAttachmentFile
}): SerializedRecordAttachment {
  return {
    object: 'projects.record-attachment',
    linkId: input.linkId,
    fileId: input.file.id,
    resourceType: input.resourceType,
    resourceId: input.resourceId,
    name: input.file.name,
    contentType: input.file.contentType,
    sizeBytes: input.file.sizeBytes,
    status: input.file.status,
    addedByUserId: input.addedByUserId,
    createdAt: input.linkCreatedAt,
  }
}
