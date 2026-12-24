import { generateId } from '../../platform/ids.js'
import {
  fileSchema,
  type File,
  type FileCallerAssertion,
} from '@876/projects/shared/storage/types/files'
import { uploadCreateParamsSchema } from '@876/projects/shared/storage/types/uploads'
import {
  PROJECT_LOGO_MAX_BYTES,
  projectLogoContentTypeSchema,
} from '@876/projects/project-identity'
import type { StorageOperations } from '@876/projects/host-contracts/storage'
import { localSuccess as ok, localFailure as fail } from '../local-result.js'
import { localFileRepository as repository } from './local.repository.js'
import type { ByteStore } from './byte-store.js'

export const now = () => Math.floor(Date.now() / 1000)
export const STORAGE_MAX_BYTES = 32 * 1024 * 1024

/** Accepts both 32-hex UUIDv7 file IDs and legacy 36-char hyphenated UUID file IDs. */
const STORAGE_FILE_ID =
  /^file_(?:[a-f0-9]{32}|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/

export function isStorageFileId(id: string): boolean {
  return STORAGE_FILE_ID.test(id)
}

function serializeLink(row: Awaited<ReturnType<typeof repository.createLink>>) {
  return {
    object: 'resource_link' as const,
    id: row.id,
    file_id: row.fileId,
    app_id: row.appId,
    resource_type: row.resourceType,
    resource_id: row.resourceId,
    relation: row.relation,
    created_by: row.createdBy,
    created_at: row.createdAt,
  }
}

async function allowed(file: File, actor: string, caller: FileCallerAssertion) {
  if (file.status === 'deleted' || file.source_app_id !== caller.sourceAppId)
    return false
  if (file.owner_type === 'organization' && file.owner_id === caller.actorOrgId)
    return true
  if (file.owner_type === 'user' && file.owner_id === caller.actorUserId)
    return true
  // System-authored artifacts have no user membership, but owning Projects
  // routes already authorize their system actor before making this assertion.
  if (actor === 'system' && caller.actorUserId === 'system') return true
  const { providers } = await import('../index.js')
  return (
    file.owner_type === 'organization' &&
    Boolean(caller.actorUserId) &&
    (await providers.identity.isWorkspaceMember(
      file.owner_id,
      caller.actorUserId!
    )) === true
  )
}

/**
 * The storage client for a byte store. File records, ownership checks, upload
 * policy and error codes are identical for every store, so a provider is only
 * as different as its bytes.
 */
export function createStorageClient(store: ByteStore): StorageOperations {
  const client: StorageOperations = {
    files: {
      async retrieve(id, caller) {
        const row = await repository.get(id)
        if (!row) return fail('storage/file-not-found')
        const file = fileSchema.parse(row.data)
        return (await allowed(file, row.actorUserId, caller))
          ? ok(file)
          : fail('storage/file-not-found')
      },
      async createReadUrl(id, caller, params = {}) {
        const result = await client.files.retrieve(id, caller)
        if (result.error || result.data.status !== 'ready')
          return fail('storage/file-not-found')
        const ttl = params.expires_in ?? 300
        if (!Number.isInteger(ttl) || ttl < 1 || ttl > 3600)
          return fail('storage/invalid-request')
        const expires = now() + ttl
        return ok({
          object: 'read_url' as const,
          url: await store.readUrl(id, expires),
          expires_at: expires,
        })
      },
      async delete(id, caller) {
        const result = await client.files.retrieve(id, caller)
        if (result.error) return result
        await repository.save(id, {
          ...result.data,
          status: 'deleted',
          updated_at: now(),
        })
        // The record is canonical and already deleted; bytes a store fails to
        // remove are unreachable (no read URL is issued for a deleted file).
        try {
          await store.remove?.(id)
        } catch {
          // best effort
        }
        return ok({ object: 'file' as const, id, deleted: true as const })
      },
    },
    uploads: {
      async create(input) {
        const parsed = uploadCreateParamsSchema.safeParse(input)
        if (!parsed.success) return fail('storage/invalid-request')
        if (
          ![
            'projects.planArtifact',
            'projects.attachment',
            'projects.projectLogo',
          ].includes(input.route_key)
        )
          return fail('storage/route-not-found')
        if (
          input.source_app_id !== '876-projects' ||
          input.owner_type !== 'organization'
        )
          return fail('storage/invalid-owner')
        // Imported here: every guard reaches this module through the providers,
        // and the contracts index builds every schema the SDK has.
        const {
          PLAN_ARTIFACT_MAX_SOURCE_BYTES,
          PLAN_ARTIFACT_SOURCE_CONTENT_TYPE,
          attachmentContentCapability,
        } = await import('@876/projects/contracts')
        const artifact = input.route_key === 'projects.planArtifact'
        const logo = input.route_key === 'projects.projectLogo'
        const maxBytes = logo
          ? PROJECT_LOGO_MAX_BYTES
          : artifact
            ? PLAN_ARTIFACT_MAX_SOURCE_BYTES
            : STORAGE_MAX_BYTES
        if (input.size_bytes > maxBytes) return fail('storage/file-too-large')
        if (
          artifact &&
          input.content_type !== PLAN_ARTIFACT_SOURCE_CONTENT_TYPE
        )
          return fail('storage/mime-not-allowed')
        if (
          logo &&
          !projectLogoContentTypeSchema.safeParse(input.content_type).success
        )
          return fail('storage/mime-not-allowed')
        if (
          !artifact &&
          !logo &&
          attachmentContentCapability(input.content_type) === null
        )
          return fail('storage/mime-not-allowed')
        const id = generateId('localFile'),
          uploadId = generateId('localUpload'),
          expires = now() + 900
        store.assertReady(id)
        const url = await store.uploadUrl(id, {
          expires,
          contentType: input.content_type,
          sizeBytes: input.size_bytes,
        })
        const file = fileSchema.parse({
          object: 'file',
          id,
          owner_type: input.owner_type,
          owner_id: input.owner_id,
          source_app_id: input.source_app_id,
          purpose: logo
            ? 'projects_project_logo'
            : artifact
              ? 'projects_plan_artifact'
              : 'projects_attachment',
          category: 'attachment',
          audience: artifact || logo ? 'app' : 'organization',
          status: 'pending',
          original_name: input.file_name,
          content_type: input.content_type,
          size_bytes: input.size_bytes,
          version_id: generateId('localFileVersion'),
          url: null,
          created_at: now(),
          updated_at: now(),
        })
        await repository.create(
          id,
          uploadId,
          input.actor_user_id,
          new Date(expires * 1000),
          file
        )
        return ok({
          object: 'upload_session' as const,
          id: uploadId,
          file_id: id,
          upload_url: url,
          method: 'PUT' as const,
          expires_at: expires,
          upload_body: 'raw' as const,
          headers: {
            'Content-Type': input.content_type,
            'Content-Length': String(input.size_bytes),
          },
        })
      },
      async complete(uploadId) {
        const row = await repository.upload(uploadId)
        if (!row) return fail('storage/upload-not-found')
        const file = fileSchema.parse(row.data)
        if (file.status === 'ready') return ok(file)
        if (file.status !== 'pending') return fail('storage/upload-not-found')
        if (row.expiresAt.getTime() <= Date.now())
          return fail('storage/upload-expired')
        const stored = await store.stat(file.id)
        if (!stored) return fail('storage/upload-incomplete')
        if (
          stored.size !== file.size_bytes ||
          (stored.contentType !== undefined &&
            stored.contentType !== file.content_type)
        )
          return fail('storage/upload-verification-failed')
        const ready = { ...file, status: 'ready' as const, updated_at: now() }
        await repository.save(file.id, ready)
        return ok(ready)
      },
    },
    resourceLinks: {
      async list(input, caller) {
        if (input.app_id !== caller.sourceAppId)
          return fail('storage/invalid-request')
        const rows = await repository.links(
          input.app_id,
          input.resource_type,
          input.resource_id,
          input.relation
        )
        const data = []
        for (const row of rows) {
          const file = await client.files.retrieve(row.fileId, caller)
          if (!file.error && file.data.status === 'ready')
            data.push(serializeLink(row))
        }
        return ok({ object: 'list' as const, data })
      },
      async create(input, caller) {
        const file = await client.files.retrieve(input.file_id, caller)
        if (file.error) return file
        if (
          file.data.status !== 'ready' ||
          input.app_id !== caller.sourceAppId ||
          input.owner_type !== file.data.owner_type ||
          input.owner_id !== file.data.owner_id ||
          input.actor_user_id !== caller.actorUserId
        )
          return fail('storage/invalid-request')
        const row = await repository.createLink({
          id: generateId('localResourceLink'),
          fileId: input.file_id,
          appId: input.app_id,
          resourceType: input.resource_type,
          resourceId: input.resource_id,
          relation: input.relation,
          createdBy: input.actor_user_id,
          createdAt: now(),
        })
        return ok(serializeLink(row))
      },
      async delete(id, caller) {
        const row = await repository.link(id)
        if (!row || row.deleted || row.appId !== caller.sourceAppId)
          return fail('storage/resource-link-not-found')
        const file = await client.files.retrieve(row.fileId, caller)
        if (file.error) return fail('storage/resource-link-not-found')
        await repository.deleteLink(id)
        return ok({
          object: 'resource_link' as const,
          id,
          deleted: true as const,
        })
      },
    },
  }
  return client
}
