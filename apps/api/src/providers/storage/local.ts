import { createHmac, timingSafeEqual } from 'node:crypto'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { fileSchema } from '@876/projects/shared/storage/types/files'
import type { StorageProvider } from '@876/projects/providers'
import { localSuccess as ok, localFailure as fail } from '../local-result.js'
import { localFileRepository as repository } from './local.repository.js'
import type { ByteStore } from './byte-store.js'
import {
  STORAGE_MAX_BYTES,
  createStorageClient,
  now,
} from './storage-client.js'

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

const diskStore: ByteStore = {
  assertReady: (id) => void storagePath(id),
  uploadUrl: (id, { expires }) => signedUrl(id, 'upload', expires),
  readUrl: (id, expires) => signedUrl(id, 'read', expires),
  async stat(id) {
    try {
      return { size: (await stat(storagePath(id))).size }
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
        return null
      throw error
    }
  },
}

export const storageLocal: StorageProvider = {
  createClient: () => createStorageClient(diskStore),
}

export const LOCAL_STORAGE_MAX_BYTES = STORAGE_MAX_BYTES
