import {
  RECORD_ATTACHMENT_MAX_CONTENT_BYTES,
  RECORD_ATTACHMENT_RELATION,
  RECORD_ATTACHMENT_SOURCE_APP_ID,
} from '@876/projects/contracts'
import { create876StorageServiceClient } from '@876/storage/service'
import type { FileCallerAssertion } from '@876/storage'

import { serviceCredential } from '../../platform/service-credential.js'
import {
  StreamLimitExceededError,
  readBoundedStream,
} from '../../platform/read-bounded-stream.js'

export type StoredAttachmentLink = {
  id: string
  fileId: string
  createdBy: string
  createdAt: number
}

export type StoredAttachmentFile = {
  id: string
  name: string
  contentType: string
  sizeBytes: number
  status: 'pending' | 'uploaded' | 'ready' | 'failed' | 'deleted'
}

export type AttachmentStorageError = {
  code:
    | 'projects/record-attachment-unavailable'
    | 'projects/record-attachment-too-large'
}

export type AttachmentStorage = {
  listLinks(input: {
    organizationId: string
    actorUserId: string | null
    resourceType: string
    resourceId: string
  }): Promise<
    | { data: StoredAttachmentLink[]; error: null }
    | { data: null; error: AttachmentStorageError }
  >
  retrieveFile(input: {
    organizationId: string
    actorUserId: string | null
    fileId: string
  }): Promise<
    | { data: StoredAttachmentFile; error: null }
    | { data: null; error: AttachmentStorageError }
  >
  readBytes(input: {
    organizationId: string
    actorUserId: string | null
    fileId: string
  }): Promise<
    | { data: Buffer; error: null }
    | { data: null; error: AttachmentStorageError }
  >
}

function storage() {
  return create876StorageServiceClient({
    baseUrl: process.env.STORAGE_API_URL,
    credential: serviceCredential(),
  })
}

function caller(
  organizationId: string,
  actorUserId: string | null
): FileCallerAssertion {
  return {
    sourceAppId: RECORD_ATTACHMENT_SOURCE_APP_ID,
    actorUserId: actorUserId ?? 'system',
    actorOrgId: organizationId,
  }
}

export function createAttachmentStorage(
  fetchImpl: typeof fetch = fetch
): AttachmentStorage {
  return {
    async listLinks(input) {
      const listed = await storage().resourceLinks.list(
        {
          app_id: RECORD_ATTACHMENT_SOURCE_APP_ID,
          resource_type: input.resourceType,
          resource_id: input.resourceId,
          relation: RECORD_ATTACHMENT_RELATION,
        },
        caller(input.organizationId, input.actorUserId)
      )
      if (listed.error !== null || !listed.data)
        return {
          data: null,
          error: { code: 'projects/record-attachment-unavailable' },
        }
      return {
        data: listed.data.data.map((link) => ({
          id: link.id,
          fileId: link.file_id,
          createdBy: link.created_by,
          createdAt: link.created_at,
        })),
        error: null,
      }
    },
    async retrieveFile(input) {
      const file = await storage().files.retrieve(
        input.fileId,
        caller(input.organizationId, input.actorUserId)
      )
      if (file.error !== null || !file.data)
        return {
          data: null,
          error: { code: 'projects/record-attachment-unavailable' },
        }
      return {
        data: {
          id: file.data.id,
          name: file.data.original_name,
          contentType: file.data.content_type,
          sizeBytes: file.data.size_bytes,
          status: file.data.status,
        },
        error: null,
      }
    },
    async readBytes(input) {
      const read = await storage().files.createReadUrl(
        input.fileId,
        caller(input.organizationId, input.actorUserId),
        { expires_in: 60 }
      )
      if (read.error !== null || !read.data)
        return {
          data: null,
          error: { code: 'projects/record-attachment-unavailable' },
        }
      const response = await fetchImpl(read.data.url, {
        signal: AbortSignal.timeout(10000),
      })
      if (!response.ok)
        return {
          data: null,
          error: { code: 'projects/record-attachment-unavailable' },
        }
      try {
        const bytes = await readBoundedStream(
          response.body,
          RECORD_ATTACHMENT_MAX_CONTENT_BYTES
        )
        return { data: bytes, error: null }
      } catch (error) {
        if (error instanceof StreamLimitExceededError)
          return {
            data: null,
            error: { code: 'projects/record-attachment-too-large' },
          }
        return {
          data: null,
          error: { code: 'projects/record-attachment-unavailable' },
        }
      }
    },
  }
}
