import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { repository, sdk } = vi.hoisted(() => ({
  repository: {
    get: vi.fn(),
    upload: vi.fn(),
    create: vi.fn(),
    save: vi.fn(),
    links: vi.fn(),
    link: vi.fn(),
    createLink: vi.fn(),
    deleteLink: vi.fn(),
  },
  sdk: {
    send: vi.fn(),
    sign: vi.fn(),
    clients: [] as Array<Record<string, unknown>>,
  },
}))
vi.mock('./local.repository.js', () => ({ localFileRepository: repository }))
vi.mock('@aws-sdk/client-s3', () => {
  const command = (name: string) =>
    class {
      readonly name = name
      constructor(readonly input: Record<string, unknown>) {}
    }
  return {
    S3Client: class {
      constructor(readonly config: Record<string, unknown>) {
        sdk.clients.push(config)
      }
      send = sdk.send
    },
    PutObjectCommand: command('Put'),
    GetObjectCommand: command('Get'),
    HeadObjectCommand: command('Head'),
    DeleteObjectCommand: command('Delete'),
  }
})
vi.mock('@aws-sdk/s3-request-presigner', () => ({ getSignedUrl: sdk.sign }))

import type { File } from '@876/projects/shared/storage/types/files'
import type { UploadCreateParams } from '@876/projects/shared/storage/types/uploads'
import { providers, setProvidersForTest } from '../index.js'
import {
  objectKey,
  readS3Config,
  resetS3ClientsForTest,
  storageS3,
} from './s3.js'

const env = {
  S3_BUCKET: 'projects-files',
  S3_REGION: 'auto',
  S3_ACCESS_KEY_ID: 'access',
  S3_SECRET_ACCESS_KEY: 'secret',
}
const caller = { sourceAppId: '876-projects', actorUserId: 'user_s3' }
const input = (
  overrides: Partial<UploadCreateParams> = {}
): UploadCreateParams => ({
  route_key: 'projects.attachment',
  owner_type: 'organization',
  owner_id: 'org_s3',
  actor_user_id: 'user_s3',
  source_app_id: '876-projects',
  file_name: 'plan.txt',
  content_type: 'text/plain',
  size_bytes: 4,
  ...overrides,
})

let row: {
  id: string
  uploadId: string
  actorUserId: string
  expiresAt: Date
  data: File
} | null

beforeEach(() => {
  vi.clearAllMocks()
  sdk.clients.length = 0
  resetS3ClientsForTest()
  row = null
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value)
  vi.stubEnv('S3_ENDPOINT', 'http://minio.internal:9000')
  vi.stubEnv('S3_PUBLIC_URL', 'https://files.example.org')
  sdk.sign.mockImplementation(
    async (
      _client: unknown,
      command: { input: { Key: string } },
      options: { expiresIn: number }
    ) => `https://signed.example/${command.input.Key}?ttl=${options.expiresIn}`
  )
  repository.links.mockResolvedValue([])
  repository.create.mockImplementation(
    async (id, uploadId, actorUserId, expiresAt, data) => {
      row = { id, uploadId, actorUserId, expiresAt, data }
    }
  )
  repository.get.mockImplementation(async (id) => (row?.id === id ? row : null))
  repository.upload.mockImplementation(async (id) =>
    row?.uploadId === id ? row : null
  )
  repository.save.mockImplementation(async (_id, data) => {
    if (row) row.data = data
  })
  setProvidersForTest({
    identity: {
      ...providers.identity,
      isWorkspaceMember: async (org, user) =>
        org === 'org_s3' && user === 'user_s3',
    },
  })
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-11-08T12:00:00Z'))
})
afterEach(() => {
  setProvidersForTest()
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

describe('readS3Config', () => {
  it('names every missing required variable at once', () => {
    expect(() => readS3Config({})).toThrow(
      'STORAGE_PROVIDER=s3 requires S3_BUCKET, S3_REGION, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY to be set.'
    )
    expect(() => readS3Config({ ...env, S3_REGION: ' ' })).toThrow(
      /requires S3_REGION to be set/
    )
  })
  it('uses path-style for a custom endpoint unless told otherwise', () => {
    expect(readS3Config(env).forcePathStyle).toBe(false)
    expect(
      readS3Config({ ...env, S3_ENDPOINT: 'http://m:9000' }).forcePathStyle
    ).toBe(true)
    expect(
      readS3Config({
        ...env,
        S3_ENDPOINT: 'http://m:9000',
        S3_FORCE_PATH_STYLE: 'false',
      }).forcePathStyle
    ).toBe(false)
    expect(
      readS3Config({ ...env, S3_FORCE_PATH_STYLE: 'true' }).forcePathStyle
    ).toBe(true)
  })
})

describe('objectKey', () => {
  it('derives the key from both UUIDv7 32-hex and legacy hyphenated server-generated file ids', () => {
    const legacyId = 'file_123e4567-e89b-12d3-a456-426614174000'
    const v7Id = 'file_0196f8b0c4a071238abc1234567890ef'
    expect(objectKey(legacyId)).toBe(`files/${legacyId}`)
    expect(objectKey(v7Id)).toBe(`files/${v7Id}`)
    for (const bad of [
      '',
      '../x',
      'file_../../etc',
      'files/file_1',
      'file_1234',
      `file_${'-'.repeat(36)}`,
      'x',
    ])
      expect(() => objectKey(bad)).toThrow('Invalid file identifier.')
  })
})

describe('S3 storage provider', () => {
  it('presigns an upload for the exact type and size and presigns against the public endpoint', async () => {
    const client = storageS3.createClient()
    const upload = await client.uploads.create(input())
    expect(upload.error).toBeNull()
    const id = upload.data!.file_id
    expect(upload.data).toMatchObject({
      method: 'PUT',
      upload_url: `https://signed.example/files/${id}?ttl=900`,
      headers: { 'Content-Type': 'text/plain', 'Content-Length': '4' },
    })
    const [signedClient, command, options] = sdk.sign.mock.calls[0]!
    expect(command.input).toEqual({
      Bucket: 'projects-files',
      Key: `files/${id}`,
      ContentType: 'text/plain',
      ContentLength: 4,
    })
    expect([...options.signableHeaders].sort()).toEqual([
      'content-length',
      'content-type',
    ])
    expect(signedClient.config).toMatchObject({
      endpoint: 'https://files.example.org',
      forcePathStyle: true,
      requestChecksumCalculation: 'WHEN_REQUIRED',
    })
    // Server-side head/delete use the internal endpoint.
    expect(sdk.clients.map((config) => config.endpoint)).toContain(
      'http://minio.internal:9000'
    )
  })

  it('verifies the stored object before marking a file ready', async () => {
    const client = storageS3.createClient()
    const upload = await client.uploads.create(input())
    const uploadId = upload.data!.id

    sdk.send.mockRejectedValueOnce(
      Object.assign(new Error('missing'), { name: 'NotFound' })
    )
    expect((await client.uploads.complete(uploadId)).error?.code).toBe(
      'storage/upload-incomplete'
    )
    sdk.send.mockRejectedValueOnce(
      Object.assign(new Error('missing'), {
        $metadata: { httpStatusCode: 404 },
      })
    )
    expect((await client.uploads.complete(uploadId)).error?.code).toBe(
      'storage/upload-incomplete'
    )
    sdk.send.mockResolvedValueOnce({
      ContentLength: 5,
      ContentType: 'text/plain',
    })
    expect((await client.uploads.complete(uploadId)).error?.code).toBe(
      'storage/upload-verification-failed'
    )
    sdk.send.mockResolvedValueOnce({
      ContentLength: 4,
      ContentType: 'image/png',
    })
    expect((await client.uploads.complete(uploadId)).error?.code).toBe(
      'storage/upload-verification-failed'
    )
    sdk.send.mockResolvedValueOnce({
      ContentLength: 4,
      ContentType: 'text/plain',
    })
    const done = await client.uploads.complete(uploadId)
    expect(done.data?.status).toBe('ready')
    // Completing again is idempotent and does not query the store.
    sdk.send.mockClear()
    expect((await client.uploads.complete(uploadId)).data?.status).toBe('ready')
    expect(sdk.send).not.toHaveBeenCalled()
  })

  it('lets a failure other than a missing object surface instead of masking it', async () => {
    const client = storageS3.createClient()
    const upload = await client.uploads.create(input())
    sdk.send.mockRejectedValueOnce(new Error('network down'))
    await expect(client.uploads.complete(upload.data!.id)).rejects.toThrow(
      'network down'
    )
  })

  it('expires an upload session', async () => {
    const client = storageS3.createClient()
    const upload = await client.uploads.create(input())
    vi.setSystemTime(new Date('2026-11-08T12:20:00Z'))
    expect((await client.uploads.complete(upload.data!.id)).error?.code).toBe(
      'storage/upload-expired'
    )
  })

  it('issues read URLs only for ready files the caller can see, within the allowed lifetime', async () => {
    const client = storageS3.createClient()
    const upload = await client.uploads.create(input())
    const id = upload.data!.file_id
    expect((await client.files.createReadUrl(id, caller)).error?.code).toBe(
      'storage/file-not-found'
    )
    sdk.send.mockResolvedValueOnce({
      ContentLength: 4,
      ContentType: 'text/plain',
    })
    await client.uploads.complete(upload.data!.id)
    const read = await client.files.createReadUrl(id, caller, {
      expires_in: 60,
    })
    expect(read.data).toMatchObject({
      object: 'read_url',
      url: `https://signed.example/files/${id}?ttl=60`,
    })
    expect(
      (await client.files.createReadUrl(id, caller, { expires_in: 7200 })).error
        ?.code
    ).toBe('storage/invalid-request')
    expect(
      (
        await client.files.createReadUrl(id, {
          sourceAppId: '876-projects',
          actorUserId: 'someone-else',
        })
      ).error?.code
    ).toBe('storage/file-not-found')
  })

  it('soft-deletes the record, removes the bytes and tolerates a failed removal', async () => {
    const client = storageS3.createClient()
    const upload = await client.uploads.create(input())
    const id = upload.data!.file_id
    sdk.send.mockResolvedValueOnce({
      ContentLength: 4,
      ContentType: 'text/plain',
    })
    await client.uploads.complete(upload.data!.id)

    sdk.send.mockClear()
    sdk.send.mockRejectedValueOnce(new Error('bucket unavailable'))
    const removed = await client.files.delete(id, caller)
    expect(removed.data).toEqual({ object: 'file', id, deleted: true })
    expect(sdk.send.mock.calls[0]![0]).toMatchObject({
      name: 'Delete',
      input: { Bucket: 'projects-files', Key: `files/${id}` },
    })
    expect(row!.data.status).toBe('deleted')
    expect((await client.files.retrieve(id, caller)).error?.code).toBe(
      'storage/file-not-found'
    )
  })

  it('keeps the disk provider error codes for rejected uploads', async () => {
    const client = storageS3.createClient()
    const codes = async (overrides: Partial<UploadCreateParams>) =>
      (await client.uploads.create(input(overrides))).error?.code
    expect(await codes({ route_key: 'projects.unknown' })).toBe(
      'storage/route-not-found'
    )
    expect(await codes({ source_app_id: 'other' })).toBe(
      'storage/invalid-owner'
    )
    expect(await codes({ owner_type: 'user' })).toBe('storage/invalid-owner')
    expect(await codes({ size_bytes: 64 * 1024 * 1024 })).toBe(
      'storage/file-too-large'
    )
    expect(await codes({ content_type: 'application/x-msdownload' })).toBe(
      'storage/mime-not-allowed'
    )
    expect(sdk.sign).not.toHaveBeenCalled()
  })

  it('fails before creating a session when the S3 configuration is incomplete', async () => {
    vi.stubEnv('S3_BUCKET', '')
    await expect(
      storageS3.createClient().uploads.create(input())
    ).rejects.toThrow(/requires S3_BUCKET/)
    expect(repository.create).not.toHaveBeenCalled()
  })

  it('keeps stored legacy hyphenated file IDs readable and deletable', async () => {
    const legacyId = 'file_123e4567-e89b-12d3-a456-426614174000'
    row = {
      id: legacyId,
      uploadId: 'upl_123e4567-e89b-12d3-a456-426614174000',
      actorUserId: 'user_s3',
      expiresAt: new Date('2026-11-08T13:00:00Z'),
      data: {
        object: 'file',
        id: legacyId,
        owner_type: 'organization',
        owner_id: 'org_s3',
        source_app_id: '876-projects',
        purpose: 'projects_attachment',
        category: 'attachment',
        audience: 'organization',
        status: 'ready',
        original_name: 'legacy.txt',
        content_type: 'text/plain',
        size_bytes: 6,
        version_id: 'ver_123e4567-e89b-12d3-a456-426614174000',
        url: null,
        created_at: 1700000000,
        updated_at: 1700000000,
      },
    }
    const client = storageS3.createClient()
    const read = await client.files.createReadUrl(legacyId, caller)
    expect(read.error).toBeNull()
    expect(read.data?.url).toBe(
      `https://signed.example/files/${legacyId}?ttl=300`
    )

    sdk.send.mockResolvedValueOnce({})
    const removed = await client.files.delete(legacyId, caller)
    expect(removed).toEqual({
      data: { object: 'file', id: legacyId, deleted: true },
      error: null,
    })
    expect(sdk.send.mock.calls[0]![0]).toMatchObject({
      name: 'Delete',
      input: { Bucket: 'projects-files', Key: `files/${legacyId}` },
    })
  })
})
