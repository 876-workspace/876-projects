import { createHash } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  delivery: { retrieveExecution: vi.fn(), retrieveRun: vi.fn() },
  tenants: { resolveTenant: vi.fn() },
  projects: { resolveProject: vi.fn() },
  repository: {
    createArtifact: vi.fn(),
    findArtifact: vi.fn(),
    listArtifacts: vi.fn(),
    appendVersion: vi.fn(),
    findVersion: vi.fn(),
    listVersions: vi.fn(),
    updateArtifactStatus: vi.fn(),
  },
}))

vi.mock('../../tenants/index.js', () => mocks.tenants)
vi.mock('../../projects/index.js', () => mocks.projects)
vi.mock('../../delivery/index.js', () => mocks.delivery)
vi.mock('../plan-artifacts.repository.js', () => mocks.repository)

const service = await import('../plan-artifacts.service.js')

const TENANT = { id: 'ten_1' }
const PROJECT = { id: 'prj_1' }
const CREATED_AT = 1787767200

function artifactRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'art_abcdefgh',
    tenantId: TENANT.id,
    projectId: PROJECT.id,
    title: 'Viz',
    description: '',
    status: 'active',
    currentVersion: 1,
    authorUserId: 'usr_1',
    authorExecutionId: null,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    _count: { versions: 1 },
    ...overrides,
  }
}

function versionRow(overrides: Record<string, unknown> = {}) {
  return {
    artifactId: 'art_abcdefgh',
    version: 1,
    contentHash: createHash('sha256').update('<p>hi</p>').digest('hex'),
    byteSize: 9,
    fileId: 'file_1',
    fallbackText: 'Static fallback',
    searchableSummary: 'Searchable summary',
    authorUserId: 'usr_1',
    authorExecutionId: null,
    createdAt: CREATED_AT,
    ...overrides,
  }
}

function storageStub(overrides: Record<string, unknown> = {}) {
  return {
    openUpload: vi.fn(async () => ({
      data: {
        sessionId: 'upl_1',
        fileId: 'file_1',
        uploadUrl: 'https://r2.example/upload',
        method: 'PUT',
        headers: {},
        expiresAt: CREATED_AT + 300,
      },
      error: null,
    })),
    completeUpload: vi.fn(async () => ({
      data: {
        id: 'file_1',
        ownerId: 'org_1',
        ownerType: 'organization',
        sourceAppId: '876-projects',
        purpose: 'projects_plan_artifact',
        category: 'attachment',
        audience: 'app',
        status: 'ready',
        contentType: 'text/html',
        sizeBytes: 11,
      },
      error: null,
    })),
    createReadUrl: vi.fn(async () => ({
      data: { url: 'https://r2.example/read' },
      error: null,
    })),
    fetchBytes: vi.fn(async () => Buffer.from('<p>hi</p>')),
    deleteFile: vi.fn(async () => ({ data: null, error: null })),
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.tenants.resolveTenant.mockResolvedValue(TENANT)
  mocks.projects.resolveProject.mockResolvedValue(PROJECT)
})

describe('plan artifact service', () => {
  it.each(['create', 'publish'])(
    'rejects a cross-project execution before artifact %s',
    async (operation) => {
      mocks.delivery.retrieveExecution.mockResolvedValue({
        data: { runId: 'run_foreign' },
        error: null,
      })
      mocks.delivery.retrieveRun.mockResolvedValue({
        data: { projectId: 'prj_foreign' },
        error: null,
      })
      const storage = storageStub()
      const result =
        operation === 'create'
          ? await service.create('org_1', 'prj_1', {
              title: 'Viz',
              authorExecutionId: 'agex_foreign',
            })
          : await service.createVersion(
              'org_1',
              'prj_1',
              'art_abcdefgh',
              {
                uploadSessionId: 'upl_1',
                fallbackText: 'Fallback',
                searchableSummary: 'Summary',
                authorExecutionId: 'agex_foreign',
              },
              storage as never
            )
      expect(result.error?.code).toBe('projects/agent-execution-not-found')
      expect(mocks.repository.createArtifact).not.toHaveBeenCalled()
      expect(storage.completeUpload).not.toHaveBeenCalled()
      expect(mocks.repository.appendVersion).not.toHaveBeenCalled()
    }
  )

  it.each(['sourceAppId', 'purpose', 'category', 'audience'])(
    'rejects another upload policy (%s) without deleting bytes',
    async (field) => {
      mocks.repository.findArtifact.mockResolvedValue(artifactRow())
      const storage = storageStub()
      const file = (await storage.completeUpload()).data
      storage.completeUpload.mockResolvedValue({
        data: { ...file, [field]: 'other' },
        error: null,
      })
      const result = await service.createVersion(
        'org_1',
        'prj_1',
        'art_abcdefgh',
        {
          uploadSessionId: 'upl_1',
          fallbackText: 'Fallback',
          searchableSummary: 'Summary',
        },
        storage as never
      )
      expect(result.error?.code).toBe('projects/artifact-upload-failed')
      expect(storage.deleteFile).not.toHaveBeenCalled()
      expect(storage.fetchBytes).not.toHaveBeenCalled()
      expect(mocks.repository.appendVersion).not.toHaveBeenCalled()
    }
  )

  it('creates an artifact with a single author', async () => {
    mocks.repository.createArtifact.mockResolvedValue(
      artifactRow({ currentVersion: 0, _count: { versions: 0 } })
    )
    const result = await service.create('org_1', 'prj_1', {
      title: 'Viz',
      authorUserId: 'usr_1',
    })
    expect(result.error).toBeNull()
    expect(result.data?.id).toBe('art_abcdefgh')
    expect(mocks.repository.createArtifact).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: 'ten_1', projectId: 'prj_1' })
    )
  })

  it('returns tenant-not-found before touching the repository', async () => {
    mocks.tenants.resolveTenant.mockResolvedValue(null)
    const result = await service.create('org_1', 'prj_1', { title: 'Viz' })
    expect(result.error?.code).toBe('projects/tenant-not-found')
    expect(mocks.repository.createArtifact).not.toHaveBeenCalled()
  })

  it('refuses uploads for revoked artifacts', async () => {
    mocks.repository.findArtifact.mockResolvedValue(
      artifactRow({ status: 'revoked' })
    )
    const storage = storageStub()
    const result = await service.openUpload(
      'org_1',
      'prj_1',
      'art_abcdefgh',
      { contentType: 'text/html', sizeBytes: 100, fileName: 'v.html' },
      'usr_1',
      storage as never
    )
    expect(result.error?.code).toBe('projects/artifact-not-found')
    expect(storage.openUpload).not.toHaveBeenCalled()
  })

  it('completes a version only for verified ready files', async () => {
    mocks.repository.findArtifact.mockResolvedValue(artifactRow())
    mocks.repository.appendVersion.mockResolvedValue({ ok: true, version: 2 })
    mocks.repository.findVersion.mockResolvedValue(versionRow({ version: 2 }))
    const result = await service.createVersion(
      'org_1',
      'prj_1',
      'art_abcdefgh',
      {
        uploadSessionId: 'upl_1',
        fallbackText: 'Static fallback',
        searchableSummary: 'Searchable summary',
        authorUserId: 'usr_1',
      },
      storageStub() as never
    )
    expect(result.error).toBeNull()
    expect(result.data?.version).toBe(2)
    expect(mocks.repository.appendVersion).toHaveBeenCalledWith(
      'art_abcdefgh',
      expect.objectContaining({
        contentHash: createHash('sha256').update('<p>hi</p>').digest('hex'),
        byteSize: 9,
      })
    )
  })

  it('rejects foreign uploads without deleting their bytes', async () => {
    mocks.repository.findArtifact.mockResolvedValue(artifactRow())
    const storage = storageStub({
      completeUpload: vi.fn(async () => ({
        data: {
          id: 'file_1',
          ownerId: 'org_other',
          ownerType: 'organization',
          sourceAppId: '876-projects',
          purpose: 'projects_plan_artifact',
          category: 'attachment',
          audience: 'app',
          status: 'ready',
          contentType: 'text/html',
          sizeBytes: 11,
        },
        error: null,
      })),
    })
    const result = await service.createVersion(
      'org_1',
      'prj_1',
      'art_abcdefgh',
      {
        uploadSessionId: 'upl_1',
        fallbackText: 'Static fallback',
        searchableSummary: 'Searchable summary',
      },
      storage as never
    )
    expect(result.error?.code).toBe('projects/artifact-upload-failed')
    expect(storage.deleteFile).not.toHaveBeenCalled()
    expect(mocks.repository.appendVersion).not.toHaveBeenCalled()
  })

  it('rejects oversized bytes even after storage completion', async () => {
    mocks.repository.findArtifact.mockResolvedValue(artifactRow())
    const storage = storageStub({
      completeUpload: vi.fn(async () => ({
        data: {
          id: 'file_1',
          ownerId: 'org_1',
          ownerType: 'organization',
          sourceAppId: '876-projects',
          purpose: 'projects_plan_artifact',
          category: 'attachment',
          audience: 'app',
          status: 'ready',
          contentType: 'text/html',
          sizeBytes: 2 * 1024 * 1024,
        },
        error: null,
      })),
    })
    const result = await service.createVersion(
      'org_1',
      'prj_1',
      'art_abcdefgh',
      {
        uploadSessionId: 'upl_1',
        fallbackText: 'Static fallback',
        searchableSummary: 'Searchable summary',
      },
      storage as never
    )
    expect(result.error?.code).toBe('projects/artifact-source-too-large')
    expect(mocks.repository.appendVersion).not.toHaveBeenCalled()
  })

  it('returns a stale-version conflict with IDs-only details', async () => {
    mocks.repository.findArtifact.mockResolvedValue(artifactRow())
    mocks.repository.appendVersion.mockResolvedValue({
      ok: false,
      currentVersion: 2,
    })
    const result = await service.createVersion(
      'org_1',
      'prj_1',
      'art_abcdefgh',
      {
        uploadSessionId: 'upl_1',
        fallbackText: 'Static fallback',
        searchableSummary: 'Searchable summary',
        expectedVersion: 1,
      },
      storageStub() as never
    )
    expect(result.error?.code).toBe('projects/artifact-stale-version')
    expect(result.error?.details).toEqual({
      expectedVersion: 1,
      currentVersion: 2,
    })
  })

  it('resolves revoked pins as unavailable with the stored fallback', async () => {
    mocks.repository.findArtifact.mockResolvedValue(
      artifactRow({ status: 'revoked' })
    )
    mocks.repository.findVersion.mockResolvedValue(versionRow())
    const result = await service.resolve('org_1', 'prj_1', 'art_abcdefgh', 1)
    expect(result.error).toBeNull()
    expect(result.data?.available).toBe(false)
    expect(result.data?.fallbackText).toBe('Static fallback')
    expect(result.data?.contentHash).toBeNull()
  })

  it('reports unknown versions without repointing', async () => {
    mocks.repository.findArtifact.mockResolvedValue(artifactRow())
    mocks.repository.findVersion.mockResolvedValue(null)
    const result = await service.resolve('org_1', 'prj_1', 'art_abcdefgh', 9)
    expect(result.error?.code).toBe('projects/artifact-version-not-found')
  })

  it('serves exact bytes only when the hash matches the pin', async () => {
    mocks.repository.findArtifact.mockResolvedValue(artifactRow())
    mocks.repository.findVersion.mockResolvedValue(versionRow())
    const result = await service.readContent(
      'org_1',
      'prj_1',
      'art_abcdefgh',
      1,
      'usr_1',
      storageStub() as never
    )
    expect(result.error).toBeNull()
    expect(result.data?.bytes.toString()).toBe('<p>hi</p>')
    expect(result.data?.contentSecurityPolicy).toContain("connect-src 'none'")
  })

  it('refuses revoked bytes with 410 and keeps the fallback path', async () => {
    mocks.repository.findArtifact.mockResolvedValue(
      artifactRow({ status: 'revoked' })
    )
    const storage = storageStub()
    const result = await service.readContent(
      'org_1',
      'prj_1',
      'art_abcdefgh',
      1,
      'usr_1',
      storage as never
    )
    expect(result.error?.code).toBe('projects/artifact-revoked')
    expect(storage.fetchBytes).not.toHaveBeenCalled()
  })

  it('treats hash drift as an internal error and serves nothing', async () => {
    mocks.repository.findArtifact.mockResolvedValue(artifactRow())
    mocks.repository.findVersion.mockResolvedValue(versionRow())
    const storage = storageStub({
      fetchBytes: vi.fn(async () => Buffer.from('<p>tampered</p>')),
    })
    const result = await service.readContent(
      'org_1',
      'prj_1',
      'art_abcdefgh',
      1,
      'usr_1',
      storage as never
    )
    expect(result.error?.code).toBe('projects/internal-error')
  })

  it('validates pinned artifact versions before a revision is stored', async () => {
    mocks.repository.findArtifact.mockResolvedValue(artifactRow())
    mocks.repository.findVersion.mockResolvedValue(versionRow())
    const error = await service.validatePins('ten_1', 'prj_1', {
      schema: '876.richdoc',
      version: 1,
      blocks: [
        {
          id: 'blk_pin1',
          type: 'interactive-html',
          data: {
            artifactId: 'art_abcdefgh',
            artifactVersion: 1,
            title: 'Viz',
          },
        },
      ],
    } as never)
    expect(error).toBeNull()
    expect(mocks.repository.findArtifact).toHaveBeenCalledWith(
      'ten_1',
      'prj_1',
      'art_abcdefgh'
    )
    expect(mocks.repository.findVersion).toHaveBeenCalledWith('art_abcdefgh', 1)
  })

  it('accepts pins to revoked artifacts because the fallback still renders', async () => {
    mocks.repository.findArtifact.mockResolvedValue(
      artifactRow({ status: 'revoked' })
    )
    mocks.repository.findVersion.mockResolvedValue(versionRow())
    const error = await service.validatePins('ten_1', 'prj_1', {
      schema: '876.richdoc',
      version: 1,
      blocks: [
        {
          id: 'blk_pin1',
          type: 'interactive-html',
          data: {
            artifactId: 'art_abcdefgh',
            artifactVersion: 1,
            title: 'Viz',
          },
        },
      ],
    } as never)
    expect(error).toBeNull()
  })

  it('rejects stale attaches to unknown artifacts, deleted rows, and missing versions', async () => {
    const doc = (artifactVersion: number) =>
      ({
        schema: '876.richdoc',
        version: 1,
        blocks: [
          {
            id: 'blk_pin1',
            type: 'interactive-html',
            data: {
              artifactId: 'art_abcdefgh',
              artifactVersion,
              title: 'Viz',
            },
          },
        ],
      }) as never
    mocks.repository.findArtifact.mockResolvedValue(null)
    const unknown = await service.validatePins('ten_1', 'prj_1', doc(1))
    expect(unknown?.code).toBe('projects/artifact-not-found')
    expect(unknown?.details).toMatchObject({ blockId: 'blk_pin1' })

    mocks.repository.findArtifact.mockResolvedValue(
      artifactRow({ status: 'deleted' })
    )
    const deleted = await service.validatePins('ten_1', 'prj_1', doc(1))
    expect(deleted?.code).toBe('projects/artifact-not-found')

    mocks.repository.findArtifact.mockResolvedValue(artifactRow())
    mocks.repository.findVersion.mockResolvedValue(null)
    const missing = await service.validatePins('ten_1', 'prj_1', doc(9))
    expect(missing?.code).toBe('projects/artifact-version-not-found')
    expect(missing?.details).toMatchObject({
      blockId: 'blk_pin1',
      artifactVersion: 9,
    })
  })

  it('tombstones version files on delete but keeps the pins', async () => {
    mocks.repository.findArtifact.mockResolvedValue(artifactRow())
    mocks.repository.listVersions.mockResolvedValue([
      versionRow(),
      versionRow({ version: 2, fileId: 'file_2' }),
    ])
    mocks.repository.updateArtifactStatus.mockResolvedValue(
      artifactRow({ status: 'deleted' })
    )
    const storage = storageStub()
    const result = await service.destroy(
      'org_1',
      'prj_1',
      'art_abcdefgh',
      storage as never
    )
    expect(result.error).toBeNull()
    expect(result.data?.status).toBe('deleted')
    expect(storage.deleteFile).toHaveBeenCalledWith('file_1', null)
    expect(storage.deleteFile).toHaveBeenCalledWith('file_2', null)
  })
})
