import { create876StorageServiceClient } from '@876/storage/service'
import { serviceCredential } from '../../platform/service-credential.js'
import { PLAN_ARTIFACT_MAX_SOURCE_BYTES } from '@876/projects/contracts'
import { readBoundedStream } from '../../platform/read-bounded-stream.js'

export const PLAN_ARTIFACT_SOURCE_APP_ID = '876-projects'

export type ArtifactUploadSession = {
  sessionId: string
  fileId: string
  uploadUrl: string
  uploadBody: 'raw' | 'multipart'
  method: string
  headers: Record<string, string>
  expiresAt: number
}

export type ArtifactStoredFile = {
  id: string
  ownerId: string
  ownerType: string
  sourceAppId: string
  purpose: string
  category: string
  audience: string
  status: string
  contentType: string
  sizeBytes: number
}

export type ArtifactStorage = {
  openUpload(input: {
    organizationId: string
    actorUserId: string | null
    fileName: string
    contentType: string
    sizeBytes: number
  }): Promise<
    | { data: ArtifactUploadSession; error: null }
    | { data: null; error: { code: string } }
  >
  completeUpload(
    sessionId: string
  ): Promise<
    | { data: ArtifactStoredFile; error: null }
    | { data: null; error: { code: string } }
  >
  createReadUrl(
    fileId: string,
    actorUserId: string | null
  ): Promise<
    | { data: { url: string }; error: null }
    | { data: null; error: { code: string } }
  >
  fetchBytes(url: string): Promise<Buffer>
  deleteFile(
    fileId: string,
    actorUserId: string | null
  ): Promise<
    { data: null; error: null } | { data: null; error: { code: string } }
  >
}

function storage() {
  return create876StorageServiceClient({
    baseUrl: process.env.STORAGE_API_URL,
    credential: serviceCredential(),
  })
}

export function createArtifactStorage(
  fetchImpl: typeof fetch = fetch
): ArtifactStorage {
  return {
    async openUpload(input) {
      const started = await storage().uploads.create({
        route_key: 'projects.planArtifact',
        owner_type: 'organization',
        owner_id: input.organizationId,
        actor_user_id: input.actorUserId ?? 'system',
        source_app_id: PLAN_ARTIFACT_SOURCE_APP_ID,
        file_name: input.fileName,
        content_type: input.contentType,
        size_bytes: input.sizeBytes,
      })
      if (started.error !== null || !started.data)
        return {
          data: null,
          error: { code: 'projects/artifact-upload-failed' },
        }
      return {
        data: {
          sessionId: started.data.id,
          fileId: started.data.file_id,
          uploadUrl: started.data.upload_url,
          uploadBody: started.data.upload_body,
          method: started.data.method,
          headers: { ...started.data.headers },
          expiresAt: started.data.expires_at,
        },
        error: null,
      }
    },
    async completeUpload(sessionId) {
      const completed = await storage().uploads.complete(sessionId)
      if (completed.error !== null || !completed.data)
        return {
          data: null,
          error: { code: 'projects/artifact-upload-failed' },
        }
      const file = completed.data
      return {
        data: {
          id: file.id,
          ownerId: file.owner_id,
          ownerType: file.owner_type,
          sourceAppId: file.source_app_id,
          purpose: file.purpose,
          category: file.category,
          audience: file.audience,
          status: file.status,
          contentType: file.content_type,
          sizeBytes: file.size_bytes,
        },
        error: null,
      }
    },
    async createReadUrl(fileId, actorUserId) {
      const read = await storage().files.createReadUrl(
        fileId,
        {
          sourceAppId: PLAN_ARTIFACT_SOURCE_APP_ID,
          actorUserId: actorUserId ?? 'system',
        },
        { expires_in: 60 }
      )
      if (read.error !== null || !read.data)
        return {
          data: null,
          error: { code: 'projects/artifact-version-not-found' },
        }
      return { data: { url: read.data.url }, error: null }
    },
    async fetchBytes(url) {
      const response = await fetchImpl(url, {
        signal: AbortSignal.timeout(10000),
      })
      if (!response.ok)
        throw new Error(`Artifact bytes unavailable: ${response.status}`)
      return readBoundedStream(response.body, PLAN_ARTIFACT_MAX_SOURCE_BYTES)
    },
    async deleteFile(fileId, actorUserId) {
      const removed = await storage().files.delete(fileId, {
        sourceAppId: PLAN_ARTIFACT_SOURCE_APP_ID,
        actorUserId: actorUserId ?? 'system',
      })
      if (removed.error !== null)
        return { data: null, error: { code: removed.error.code } }
      return { data: null, error: null }
    },
  }
}
