import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import {
  fileSchema,
  type File,
  type FileCallerAssertion,
} from '@876/projects/shared/storage/types/files'
import { uploadCreateParamsSchema } from '@876/projects/shared/storage/types/uploads'
import type { StorageProvider } from './types.js'
import {
  PLAN_ARTIFACT_MAX_SOURCE_BYTES,
  PLAN_ARTIFACT_SOURCE_CONTENT_TYPE,
  attachmentContentCapability,
} from '@876/projects/contracts'
import { localSuccess as ok, localFailure as fail } from '../local-result.js'
import { localFileRepository as repository } from './local.repository.js'

const now = () => Math.floor(Date.now() / 1000)
const MAX_BYTES = 32 * 1024 * 1024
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
function storagePath(id: string) {
  if (!/^file_[a-f0-9-]{36}$/.test(id))
    throw new Error('Invalid local file identifier.')
  if (!process.env.LOCAL_STORAGE_DIR)
    throw new Error('LOCAL_STORAGE_DIR is required for disk storage.')
  return join(resolve(process.env.LOCAL_STORAGE_DIR), id)
}
function signature(id: string, action: string, expires: number) {
  const secret = process.env.LOCAL_AUTH_SECRET
  if (!secret || Buffer.byteLength(secret) < 32)
    throw new Error('LOCAL_AUTH_SECRET must contain at least 32 bytes.')
  return createHmac('sha256', secret)
    .update(`storage:${action}:${id}:${expires}`)
    .digest('hex')
}
function signedUrl(id: string, action: 'read' | 'upload', expires: number) {
  const base = process.env.LOCAL_STORAGE_URL
  if (!base)
    throw new Error('LOCAL_STORAGE_URL must be the public Projects API origin.')
  const url = new URL(`/local/storage/${id}/${action}`, base)
  url.searchParams.set('expires', String(expires))
  url.searchParams.set('signature', signature(id, action, expires))
  return url.toString()
}
export function verifyLocalStorageUrl(
  id: string,
  action: 'read' | 'upload',
  expires: string,
  supplied: string
) {
  const expiry = Number(expires)
  if (
    !/^file_[a-f0-9-]{36}$/.test(id) ||
    !Number.isSafeInteger(expiry) ||
    expiry <= now() ||
    !/^[a-f0-9]{64}$/.test(supplied)
  )
    return false
  return timingSafeEqual(
    Buffer.from(signature(id, action, expiry), 'hex'),
    Buffer.from(supplied, 'hex')
  )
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

/** Signed URL handlers call these byte operations; no filesystem path comes from a caller. */
export async function putLocalFile(
  id: string,
  bytes: Buffer,
  contentType: string
) {
  const row = await repository.get(id)
  if (!row || row.expiresAt.getTime() <= Date.now())
    return fail('storage/upload-expired')
  const file = fileSchema.parse(row.data)
  if (
    file.status !== 'pending' ||
    bytes.length !== file.size_bytes ||
    contentType !== file.content_type
  )
    return fail('storage/upload-verification-failed')
  const path = storagePath(id)
  await mkdir(resolve(path, '..'), { recursive: true, mode: 0o700 })
  // Exclusive creation prevents replay from replacing bytes after verification.
  try {
    await writeFile(path, bytes, { flag: 'wx', mode: 0o600 })
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST'))
      throw error
    return fail('storage/upload-verification-failed')
  }
  return ok(null)
}
export async function readLocalFile(id: string) {
  const row = await repository.get(id)
  if (!row) return null
  const file = fileSchema.parse(row.data)
  if (file.status !== 'ready') return null
  return {
    bytes: await readFile(storagePath(id)),
    contentType: file.content_type,
  }
}

export const storageLocal: StorageProvider = {
  createClient: () => ({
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
        const result = await storageLocal
          .createClient()
          .files.retrieve(id, caller)
        if (result.error || result.data.status !== 'ready')
          return fail('storage/file-not-found')
        const ttl = params.expires_in ?? 300
        if (!Number.isInteger(ttl) || ttl < 1 || ttl > 3600)
          return fail('storage/invalid-request')
        const expires = now() + ttl
        return ok({
          object: 'read_url' as const,
          url: signedUrl(id, 'read', expires),
          expires_at: expires,
        })
      },
      async delete(id, caller) {
        const result = await storageLocal
          .createClient()
          .files.retrieve(id, caller)
        if (result.error) return result
        await repository.save(id, {
          ...result.data,
          status: 'deleted',
          updated_at: now(),
        })
        return ok({ object: 'file' as const, id, deleted: true as const })
      },
    },
    uploads: {
      async create(input) {
        const parsed = uploadCreateParamsSchema.safeParse(input)
        if (!parsed.success) return fail('storage/invalid-request')
        if (
          !['projects.planArtifact', 'projects.attachment'].includes(
            input.route_key
          )
        )
          return fail('storage/route-not-found')
        if (
          input.source_app_id !== '876-projects' ||
          input.owner_type !== 'organization'
        )
          return fail('storage/invalid-owner')
        const artifact = input.route_key === 'projects.planArtifact'
        if (
          input.size_bytes >
          (artifact ? PLAN_ARTIFACT_MAX_SOURCE_BYTES : MAX_BYTES)
        )
          return fail('storage/file-too-large')
        if (
          artifact &&
          input.content_type !== PLAN_ARTIFACT_SOURCE_CONTENT_TYPE
        )
          return fail('storage/mime-not-allowed')
        if (
          !artifact &&
          attachmentContentCapability(input.content_type) === null
        )
          return fail('storage/mime-not-allowed')
        const id = `file_${randomUUID()}`,
          uploadId = `upl_${randomUUID()}`,
          expires = now() + 900
        const url = signedUrl(id, 'upload', expires)
        storagePath(id)
        const file = fileSchema.parse({
          object: 'file',
          id,
          owner_type: input.owner_type,
          owner_id: input.owner_id,
          source_app_id: input.source_app_id,
          purpose: artifact ? 'projects_plan_artifact' : 'projects_attachment',
          category: 'attachment',
          audience: artifact ? 'app' : 'organization',
          status: 'pending',
          original_name: input.file_name,
          content_type: input.content_type,
          size_bytes: input.size_bytes,
          version_id: `ver_${randomUUID()}`,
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
        let size
        try {
          size = (await stat(storagePath(file.id))).size
        } catch (error) {
          if (!(
            error instanceof Error &&
            'code' in error &&
            error.code === 'ENOENT'
          ))
            throw error
          return fail('storage/upload-incomplete')
        }
        if (size !== file.size_bytes)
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
          const file = await storageLocal
            .createClient()
            .files.retrieve(row.fileId, caller)
          if (!file.error && file.data.status === 'ready')
            data.push(serializeLink(row))
        }
        return ok({ object: 'list' as const, data })
      },
      async create(input, caller) {
        const file = await storageLocal
          .createClient()
          .files.retrieve(input.file_id, caller)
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
          id: `rl_${randomUUID()}`,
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
        const file = await storageLocal
          .createClient()
          .files.retrieve(row.fileId, caller)
        if (file.error) return fail('storage/resource-link-not-found')
        await repository.deleteLink(id)
        return ok({
          object: 'resource_link' as const,
          id,
          deleted: true as const,
        })
      },
    },
  }),
}

export const LOCAL_STORAGE_MAX_BYTES = MAX_BYTES
