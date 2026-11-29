import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import type { ByteStore } from './byte-store.js'
import { now, createStorageClient, isStorageFileId } from './storage-client.js'
import type { StorageProvider } from '@876/projects/providers'

/**
 * S3-compatible object storage (AWS S3, Cloudflare R2, MinIO, Backblaze B2).
 *
 * Only the bytes live in the bucket, under a key derived from the server
 * generated file id (`files/<id>`); callers never see keys, bucket names or
 * credentials. File records, ownership and error codes are the shared storage
 * client, so behaviour matches the disk provider. The browser PUTs and GETs
 * through short-lived presigned URLs.
 */
export type S3Config = {
  bucket: string
  region: string
  accessKeyId: string
  secretAccessKey: string
  /** Endpoint the API uses for head/delete; unset means AWS. */
  endpoint?: string
  /** Endpoint browsers reach when it differs from `endpoint` (for example MinIO in Docker). */
  publicUrl?: string
  forcePathStyle: boolean
}

const REQUIRED = [
  'S3_BUCKET',
  'S3_REGION',
  'S3_ACCESS_KEY_ID',
  'S3_SECRET_ACCESS_KEY',
] as const

type Environment = Record<string, string | undefined>

/** Reads the S3 configuration or throws one error naming every missing variable. */
export function readS3Config(env: Environment = process.env): S3Config {
  const value = (name: string) => env[name]?.trim() || undefined
  const missing = REQUIRED.filter((name) => !value(name))
  if (missing.length)
    throw new Error(
      `STORAGE_PROVIDER=s3 requires ${missing.join(', ')} to be set.`
    )
  const endpoint = value('S3_ENDPOINT')
  const explicit = value('S3_FORCE_PATH_STYLE')
  return {
    bucket: value('S3_BUCKET')!,
    region: value('S3_REGION')!,
    accessKeyId: value('S3_ACCESS_KEY_ID')!,
    secretAccessKey: value('S3_SECRET_ACCESS_KEY')!,
    endpoint,
    publicUrl: value('S3_PUBLIC_URL'),
    // Custom endpoints (MinIO, R2, B2) work with path-style addressing; AWS does not need it.
    forcePathStyle: explicit ? explicit === 'true' : Boolean(endpoint),
  }
}

/** Server-generated object key for a file id; rejects anything that is not one. */
export function objectKey(id: string): string {
  if (!isStorageFileId(id)) throw new Error('Invalid file identifier.')
  return `files/${id}`
}

const clients = new Map<string, { api: S3Client; presigner: S3Client }>()

function clientsFor(config: S3Config) {
  const key = JSON.stringify(config)
  const existing = clients.get(key)
  if (existing) return existing
  const make = (endpoint: string | undefined) =>
    new S3Client({
      region: config.region,
      endpoint,
      forcePathStyle: config.forcePathStyle,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
      // Browsers send a plain PUT; do not add checksum headers to presigned URLs.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    })
  const created = {
    api: make(config.endpoint),
    // The signature covers the host, so presign against the address browsers use.
    presigner: make(config.publicUrl ?? config.endpoint),
  }
  clients.set(key, created)
  return created
}

export function resetS3ClientsForTest(): void {
  clients.clear()
}

const isMissing = (error: unknown) =>
  typeof error === 'object' &&
  error !== null &&
  (('name' in error &&
    (error.name === 'NotFound' || error.name === 'NoSuchKey')) ||
    ('$metadata' in error &&
      (error.$metadata as { httpStatusCode?: number })?.httpStatusCode === 404))

const ttl = (expires: number) => Math.max(1, expires - now())

export const s3Store: ByteStore = {
  assertReady() {
    readS3Config()
  },
  async uploadUrl(id, { expires, contentType, sizeBytes }) {
    const config = readS3Config()
    return getSignedUrl(
      clientsFor(config).presigner,
      new PutObjectCommand({
        Bucket: config.bucket,
        Key: objectKey(id),
        ContentType: contentType,
        ContentLength: sizeBytes,
      }),
      {
        expiresIn: ttl(expires),
        // Pin the type and size the session was created for.
        signableHeaders: new Set(['content-type', 'content-length']),
      }
    )
  },
  async readUrl(id, expires) {
    const config = readS3Config()
    return getSignedUrl(
      clientsFor(config).presigner,
      new GetObjectCommand({ Bucket: config.bucket, Key: objectKey(id) }),
      { expiresIn: ttl(expires) }
    )
  },
  async stat(id) {
    const config = readS3Config()
    try {
      const head = await clientsFor(config).api.send(
        new HeadObjectCommand({ Bucket: config.bucket, Key: objectKey(id) })
      )
      return { size: head.ContentLength ?? 0, contentType: head.ContentType }
    } catch (error) {
      if (isMissing(error)) return null
      throw error
    }
  },
  async remove(id) {
    const config = readS3Config()
    await clientsFor(config).api.send(
      new DeleteObjectCommand({ Bucket: config.bucket, Key: objectKey(id) })
    )
  },
}

export const storageS3: StorageProvider = {
  createClient: () => createStorageClient(s3Store),
}
