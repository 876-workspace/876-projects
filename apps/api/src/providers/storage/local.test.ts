import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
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
  storageLocal,
  putLocalFile,
  readLocalFile,
  verifyLocalStorageUrl,
} from './local.js'
import type { File } from '@876/projects/shared/storage/types/files'
import {
  deletedResourceLinkSchema,
  resourceLinkSchema,
} from '@876/projects/shared/storage/types/resource-links'
import type { UploadCreateParams } from '@876/projects/shared/storage/types/uploads'
import { setProvidersForTest, providers } from '../index.js'
import {
  readProjectLogoBytes,
  retireProjectLogo,
  uploadProjectLogo,
} from '../../modules/record-attachments/project-logo.storage.js'

let directory: string
let row: {
  id: string
  uploadId: string
  actorUserId: string
  expiresAt: Date
  data: File
} | null
const input = (
  overrides: Partial<UploadCreateParams> = {}
): UploadCreateParams => ({
  route_key: 'projects.attachment',
  owner_type: 'organization',
  owner_id: 'org_local',
  actor_user_id: 'user_local',
  source_app_id: '876-projects',
  file_name: 'plan.txt',
  content_type: 'text/plain',
  size_bytes: 4,
  ...overrides,
})
beforeEach(async () => {
  vi.clearAllMocks()
  row = null
  repository.links.mockResolvedValue([])
  setProvidersForTest({
    identity: {
      ...providers.identity,
      isWorkspaceMember: async (org, user) =>
        org === 'org_local' && user === 'user_local',
    },
  })
  directory = await mkdtemp(join(tmpdir(), 'projects-local-storage-'))
  vi.stubEnv('LOCAL_STORAGE_DIR', directory)
  vi.stubEnv('LOCAL_STORAGE_URL', 'https://projects.example.org')
  vi.stubEnv('LOCAL_AUTH_SECRET', 'a-local-secret-that-is-at-least-32-bytes')
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-10-25T12:00:00Z'))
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
})
afterEach(async () => {
  setProvidersForTest()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.useRealTimers()
  await rm(directory, { recursive: true, force: true })
})

it('stores and retires a logo through the same file and resource-link provider', async () => {
  setProvidersForTest({ storage: storageLocal })
  const owner = {
    organizationId: 'org_local',
    projectId: 'prj_local',
    actorUserId: 'user_local',
  }
  const contentType = 'image/svg+xml'
  const bytes = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')
  repository.createLink.mockImplementation(async (data) => ({
    ...data,
    deleted: false,
  }))
  vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
    const [, , , fileId, action] = new URL(input).pathname.split('/')
    if (!fileId) return new Response(null, { status: 404 })
    if (action === 'upload') {
      const body = await new Response(init?.body).arrayBuffer()
      const written = await putLocalFile(fileId, Buffer.from(body), contentType)
      return new Response(null, { status: written.error ? 422 : 200 })
    }
    const file = await readLocalFile(fileId)
    return file
      ? new Response(new Uint8Array(file.bytes))
      : new Response(null, { status: 404 })
  })

  const fileId = await uploadProjectLogo(owner, bytes, contentType, 'logo.svg')
  if (typeof fileId !== 'string') throw new Error(fileId.message)
  expect(row?.data).toMatchObject({
    purpose: 'projects_project_logo',
    category: 'attachment',
    audience: 'app',
    status: 'ready',
  })
  expect(repository.createLink).toHaveBeenCalledWith(
    expect.objectContaining({
      fileId,
      resourceId: owner.projectId,
      relation: 'logo',
    })
  )
  expect(await readProjectLogoBytes(owner, fileId)).toEqual({
    bytes,
    contentType,
  })
  await retireProjectLogo(owner, fileId)
  expect(await readProjectLogoBytes(owner, fileId)).toBeNull()
})

it('opens, writes, verifies, reads and soft-deletes a disk file', async () => {
  const client = storageLocal.createClient()
  const upload = await client.uploads.create(input())
  expect(upload.error).toBeNull()
  const url = new URL(upload.data!.upload_url)
  const id = upload.data!.file_id
  expect(
    verifyLocalStorageUrl(
      id,
      'upload',
      url.searchParams.get('expires')!,
      url.searchParams.get('signature')!
    )
  ).toBe(true)
  expect(
    verifyLocalStorageUrl(
      id,
      'read',
      url.searchParams.get('expires')!,
      url.searchParams.get('signature')!
    )
  ).toBe(false)
  expect((await client.uploads.complete(upload.data!.id)).error?.code).toBe(
    'storage/upload-incomplete'
  )
  expect(await putLocalFile(id, Buffer.from('plan'), 'text/plain')).toEqual({
    data: null,
    error: null,
  })
  expect((await client.uploads.complete(upload.data!.id)).data?.status).toBe(
    'ready'
  )
  expect((await client.uploads.complete(upload.data!.id)).data?.id).toBe(id)
  expect((await readLocalFile(id))?.bytes.toString()).toBe('plan')
  const caller = { sourceAppId: '876-projects', actorUserId: 'user_local' }
  expect((await client.files.retrieve(id, caller)).data?.id).toBe(id)
  expect((await client.files.createReadUrl(id, caller)).data?.url).toContain(
    '/read?'
  )
  expect(
    (await client.files.createReadUrl(id, caller, { expires_in: 9999 })).error
      ?.code
  ).toBe('storage/invalid-request')
  expect((await client.files.delete(id, caller)).data).toEqual({
    object: 'file',
    id,
    deleted: true,
  })
  expect(await readLocalFile(id)).toBeNull()
  expect((await client.files.retrieve(id, caller)).error?.code).toBe(
    'storage/file-not-found'
  )
})
it('rejects cross-owner, cross-app, malformed, expired and replayed uploads', async () => {
  const client = storageLocal.createClient()
  const upload = (await client.uploads.create(input())).data!
  expect(
    (await putLocalFile(upload.file_id, Buffer.from('bad'), 'text/plain')).error
      ?.code
  ).toBe('storage/upload-verification-failed')
  expect(
    (await putLocalFile(upload.file_id, Buffer.from('plan'), 'text/html')).error
      ?.code
  ).toBe('storage/upload-verification-failed')
  expect(
    (
      await client.files.retrieve(upload.file_id, {
        sourceAppId: '876-projects',
        actorOrgId: 'org_other',
      })
    ).error?.code
  ).toBe('storage/file-not-found')
  expect(
    (
      await client.files.retrieve(upload.file_id, {
        sourceAppId: 'other',
        actorUserId: 'user_local',
      })
    ).error?.code
  ).toBe('storage/file-not-found')
  await putLocalFile(upload.file_id, Buffer.from('plan'), 'text/plain')
  expect(
    (await putLocalFile(upload.file_id, Buffer.from('evil'), 'text/plain'))
      .error?.code
  ).toBe('storage/upload-verification-failed')
  expect(
    verifyLocalStorageUrl(
      '../../etc/passwd',
      'upload',
      '9999999999',
      'a'.repeat(64)
    )
  ).toBe(false)
  vi.advanceTimersByTime(901_000)
  expect(
    (await putLocalFile(upload.file_id, Buffer.from('plan'), 'text/plain'))
      .error?.code
  ).toBe('storage/upload-expired')
  expect((await client.uploads.complete(upload.id)).error?.code).toBe(
    'storage/upload-expired'
  )
  const url = new URL(upload.upload_url)
  expect(
    verifyLocalStorageUrl(
      upload.file_id,
      'upload',
      url.searchParams.get('expires')!,
      url.searchParams.get('signature')!
    )
  ).toBe(false)
})
it('persists, lists and tombstones resource links with file authorization', async () => {
  const client = storageLocal.createClient()
  const upload = (await client.uploads.create(input())).data!
  await putLocalFile(upload.file_id, Buffer.from('plan'), 'text/plain')
  await client.uploads.complete(upload.id)
  const caller = {
    sourceAppId: '876-projects',
    actorUserId: 'user_local',
    actorOrgId: 'org_local',
  }
  const params = {
    file_id: upload.file_id,
    app_id: '876-projects',
    resource_type: 'issue',
    resource_id: 'issue_local',
    relation: 'attachment',
    owner_type: 'organization' as const,
    owner_id: 'org_local',
    actor_user_id: 'user_local',
  }
  repository.createLink.mockImplementation(async (data) => ({
    ...data,
    deleted: false,
  }))
  const created = await client.resourceLinks.create(params, caller)
  expect(resourceLinkSchema.parse(created.data)).toMatchObject({
    file_id: upload.file_id,
    resource_id: 'issue_local',
    created_by: 'user_local',
  })
  expect(created).toMatchObject({
    error: null,
    data: {
      file_id: upload.file_id,
      resource_id: 'issue_local',
      created_by: 'user_local',
    },
  })
  const saved = { ...repository.createLink.mock.calls[0]![0], deleted: false }
  repository.links.mockResolvedValue([saved])
  repository.link.mockResolvedValue(saved)
  expect((await client.resourceLinks.list(params, caller)).data?.data).toEqual([
    created.data,
  ])
  expect(
    (
      await client.resourceLinks.list(params, {
        ...caller,
        sourceAppId: 'other-app',
      })
    ).error
  ).toBeTruthy()
  expect(
    (
      await client.resourceLinks.create(
        { ...params, owner_id: 'org_other' },
        caller
      )
    ).error
  ).toBeTruthy()
  expect(
    (
      await client.resourceLinks.delete(saved.id, {
        sourceAppId: '876-projects',
        actorUserId: 'stranger',
      })
    ).error
  ).toBeTruthy()
  expect(repository.deleteLink).not.toHaveBeenCalled()
  const deletedLink = await client.resourceLinks.delete(saved.id, caller)
  expect(deletedResourceLinkSchema.parse(deletedLink.data)).toEqual({
    object: 'resource_link',
    id: saved.id,
    deleted: true,
  })
  expect(deletedLink).toEqual({
    data: { object: 'resource_link', id: saved.id, deleted: true },
    error: null,
  })
  expect(repository.deleteLink).toHaveBeenCalledWith(saved.id)
  await client.files.delete(upload.file_id, caller)
  expect((await client.resourceLinks.list(params, caller)).data?.data).toEqual(
    []
  )
})
it('enforces route and size policy, and lists no links before creation', async () => {
  const client = storageLocal.createClient()
  expect(
    (await client.uploads.create(input({ route_key: 'unknown' }))).error?.code
  ).toBe('storage/route-not-found')
  expect(
    (await client.uploads.create(input({ route_key: 'projects.planArtifact' })))
      .error?.code
  ).toBe('storage/mime-not-allowed')
  expect(
    (
      await client.uploads.create(
        input({ route_key: 'projects.planArtifact', content_type: 'text/html' })
      )
    ).data?.file_id
  ).toMatch(/^file_/)
  expect(row?.data).toMatchObject({
    purpose: 'projects_plan_artifact',
    category: 'attachment',
    audience: 'app',
  })
  expect(
    (await client.uploads.create(input({ size_bytes: 33 * 1024 * 1024 }))).error
      ?.code
  ).toBe('storage/file-too-large')
  expect(
    (await client.uploads.create(input({ size_bytes: 0 }))).error?.code
  ).toBe('storage/invalid-request')
  expect(
    (
      await client.resourceLinks.list(
        {
          app_id: '876-projects',
          resource_id: 'issue_local',
          resource_type: 'issue',
        },
        { sourceAppId: '876-projects' }
      )
    ).data?.data
  ).toEqual([])
})

it('keeps stored legacy hyphenated file IDs readable and deletable', async () => {
  const legacyId = 'file_123e4567-e89b-12d3-a456-426614174000'
  const legacyFile: File = {
    object: 'file',
    id: legacyId,
    owner_type: 'organization',
    owner_id: 'org_local',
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
  }
  row = {
    id: legacyId,
    uploadId: 'upl_123e4567-e89b-12d3-a456-426614174000',
    actorUserId: 'user_local',
    expiresAt: new Date('2026-10-25T13:00:00Z'),
    data: legacyFile,
  }
  await writeFile(join(directory, legacyId), Buffer.from('legacy'))

  const client = storageLocal.createClient()
  const caller = { sourceAppId: '876-projects', actorUserId: 'user_local' }
  const readUrl = await client.files.createReadUrl(legacyId, caller)
  expect(readUrl.error).toBeNull()
  const parsedUrl = new URL(readUrl.data!.url)
  expect(
    verifyLocalStorageUrl(
      legacyId,
      'read',
      parsedUrl.searchParams.get('expires')!,
      parsedUrl.searchParams.get('signature')!
    )
  ).toBe(true)
  expect((await readLocalFile(legacyId))?.bytes.toString()).toBe('legacy')
  expect(await client.files.delete(legacyId, caller)).toEqual({
    data: { object: 'file', id: legacyId, deleted: true },
    error: null,
  })
  expect(await readLocalFile(legacyId)).toBeNull()
})
