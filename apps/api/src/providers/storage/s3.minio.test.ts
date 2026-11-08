/**
 * Contract run against a real S3-compatible server (MinIO, R2, ...).
 *
 * Skipped unless `S3_TEST_ENDPOINT` is set, for example:
 *   docker run -d -p 127.0.0.1:59000:9000 -e MINIO_ROOT_USER=minioadmin \
 *     -e MINIO_ROOT_PASSWORD=minioadmin123 bitnamilegacy/minio:latest
 *   S3_TEST_ENDPOINT=http://127.0.0.1:59000 pnpm --filter @876/projects-api exec \
 *     vitest run --config vitest.config.ts src/providers/storage/s3.minio.test.ts
 * Optional: S3_TEST_ACCESS_KEY_ID, S3_TEST_SECRET_ACCESS_KEY, S3_TEST_BUCKET.
 * File records use an in-memory repository; the bytes go through real presigned URLs.
 */
import { randomUUID } from 'node:crypto'
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

const { repository } = vi.hoisted(() => ({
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
}))
vi.mock('./local.repository.js', () => ({ localFileRepository: repository }))

import {
  CreateBucketCommand,
  HeadBucketCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import type { File } from '@876/projects/shared/storage/types/files'
import type { UploadCreateParams } from '@876/projects/shared/storage/types/uploads'
import { providers, setProvidersForTest } from '../index.js'
import { resetS3ClientsForTest, storageS3 } from './s3.js'

const endpoint = process.env.S3_TEST_ENDPOINT
const bucket =
  process.env.S3_TEST_BUCKET ?? `projects-contract-${randomUUID().slice(0, 8)}`
const accessKeyId = process.env.S3_TEST_ACCESS_KEY_ID ?? 'minioadmin'
const secretAccessKey = process.env.S3_TEST_SECRET_ACCESS_KEY ?? 'minioadmin123'
const caller = { sourceAppId: '876-projects', actorUserId: 'user_s3' }

describe.runIf(endpoint)('S3 storage against a real server', () => {
  const files = new Map<
    string,
    { uploadId: string; actorUserId: string; expiresAt: Date; data: File }
  >()

  beforeAll(async () => {
    const admin = new S3Client({
      region: 'us-east-1',
      endpoint,
      forcePathStyle: true,
      credentials: { accessKeyId, secretAccessKey },
    })
    try {
      await admin.send(new HeadBucketCommand({ Bucket: bucket }))
    } catch {
      await admin.send(new CreateBucketCommand({ Bucket: bucket }))
    }
  })
  afterAll(() => setProvidersForTest())

  beforeEach(() => {
    files.clear()
    resetS3ClientsForTest()
    vi.stubEnv('S3_BUCKET', bucket)
    vi.stubEnv('S3_REGION', 'us-east-1')
    vi.stubEnv('S3_ENDPOINT', endpoint)
    vi.stubEnv('S3_ACCESS_KEY_ID', accessKeyId)
    vi.stubEnv('S3_SECRET_ACCESS_KEY', secretAccessKey)
    repository.links.mockResolvedValue([])
    repository.create.mockImplementation(
      async (id, uploadId, actorUserId, expiresAt, data) => {
        files.set(id, { uploadId, actorUserId, expiresAt, data })
      }
    )
    const byUpload = (uploadId: string) =>
      [...files.entries()].find(([, v]) => v.uploadId === uploadId)
    repository.get.mockImplementation(async (id) => {
      const v = files.get(id)
      return v ? { id, ...v } : null
    })
    repository.upload.mockImplementation(async (uploadId) => {
      const found = byUpload(uploadId)
      return found ? { id: found[0], ...found[1] } : null
    })
    repository.save.mockImplementation(async (id, data) => {
      const v = files.get(id)
      if (v) v.data = data
    })
    setProvidersForTest({
      identity: {
        ...providers.identity,
        isWorkspaceMember: async (org, user) =>
          org === 'org_s3' && user === 'user_s3',
      },
    })
  })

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

  async function put(
    url: string,
    headers: Record<string, string>,
    body: string
  ) {
    // fetch sets Content-Length from the body; send only the type explicitly.
    return fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': headers['Content-Type']! },
      body,
    })
  }

  it('uploads through a presigned URL, verifies, reads back and deletes', async () => {
    const client = storageS3.createClient()
    const upload = await client.uploads.create(input())
    expect(upload.error).toBeNull()
    const { id: uploadId, file_id: id, upload_url, headers } = upload.data!

    expect((await client.uploads.complete(uploadId)).error?.code).toBe(
      'storage/upload-incomplete'
    )

    const stored = await put(upload_url, headers, 'plan')
    expect(stored.status).toBe(200)
    const done = await client.uploads.complete(uploadId)
    expect(done.data?.status).toBe('ready')

    const read = await client.files.createReadUrl(id, caller, {
      expires_in: 120,
    })
    const bytes = await fetch(read.data!.url)
    expect(bytes.status).toBe(200)
    expect(await bytes.text()).toBe('plan')

    expect((await client.files.delete(id, caller)).data?.deleted).toBe(true)
    expect((await client.files.retrieve(id, caller)).error?.code).toBe(
      'storage/file-not-found'
    )
    // The bytes are gone from the bucket.
    expect((await fetch(read.data!.url)).status).toBe(404)
  })

  it('refuses bytes whose type or size differs from the session (signed headers)', async () => {
    const client = storageS3.createClient()
    const upload = await client.uploads.create(input())
    const wrongType = await fetch(upload.data!.upload_url, {
      method: 'PUT',
      headers: { 'Content-Type': 'image/png' },
      body: 'plan',
    })
    expect(wrongType.status).toBeGreaterThanOrEqual(400)
    const wrongSize = await put(
      upload.data!.upload_url,
      upload.data!.headers,
      'plan-and-more'
    )
    expect(wrongSize.status).toBeGreaterThanOrEqual(400)
    expect((await client.uploads.complete(upload.data!.id)).error?.code).toBe(
      'storage/upload-incomplete'
    )
  })

  it('rejects a presigned URL whose signed parameters were tampered with', async () => {
    const client = storageS3.createClient()
    const upload = await client.uploads.create(input())
    const url = new URL(upload.data!.upload_url)
    url.searchParams.set('X-Amz-Expires', '1')
    expect(
      (await put(url.toString(), upload.data!.headers, 'plan')).status
    ).toBeGreaterThanOrEqual(400)
  })
})
