import { beforeEach, describe, expect, it, vi } from 'vitest'

const { tenantsApi, issuesApi, projectsApi, workStructureApi, commentsApi } =
  vi.hoisted(() => ({
    tenantsApi: { resolveTenant: vi.fn() },
    issuesApi: { resolveIssue: vi.fn() },
    projectsApi: { resolveProject: vi.fn() },
    workStructureApi: {
      resolveMilestoneById: vi.fn(),
      resolveTaskListById: vi.fn(),
    },
    commentsApi: { list: vi.fn(), retrieveById: vi.fn() },
  }))

vi.mock('../../tenants/index.js', () => tenantsApi)
vi.mock('../../issues/index.js', () => issuesApi)
vi.mock('../../projects/index.js', () => projectsApi)
vi.mock('../../work-structure/index.js', () => workStructureApi)
vi.mock('../../comments/index.js', () => commentsApi)

const { list, readContent } = await import('../record-attachments.service.js')
import type { AttachmentStorage } from '../record-attachments.storage.js'

function storageStub(
  overrides: Partial<AttachmentStorage> = {}
): AttachmentStorage {
  return {
    listLinks: async () => ({ data: [], error: null }),
    retrieveFile: async ({ fileId }: { fileId: string }) => ({
      data: {
        id: fileId,
        name: 'shot.png',
        contentType: 'image/png',
        sizeBytes: 12,
        status: 'ready' as const,
      },
      error: null,
    }),
    readBytes: async () => ({ data: Buffer.from('bytes'), error: null }),
    ...overrides,
  }
}

function link(fileId: string, id = `rlink_${fileId}`) {
  return { id, fileId, createdBy: 'usr_1', createdAt: 1788400000 }
}

beforeEach(() => {
  vi.clearAllMocks()
  tenantsApi.resolveTenant.mockResolvedValue({
    id: 'tnt_1',
    organizationId: 'org_1',
  })
})

describe('record attachment listing', () => {
  it('resolves an issue identifier and returns file metadata', async () => {
    issuesApi.resolveIssue.mockResolvedValue({
      id: 'iss_1',
      deletedAt: null,
    })
    const listLinks = vi.fn(async () => ({
      data: [link('file_1')],
      error: null,
    }))
    const storage = storageStub({ listLinks })

    const result = await list(
      'org_1',
      { resourceType: 'issue', resourceId: 'PROJ-12' },
      null,
      storage
    )

    expect(result.error).toBeNull()
    expect(result.data).toEqual({
      attachments: [
        {
          object: 'projects.record-attachment',
          linkId: 'rlink_file_1',
          fileId: 'file_1',
          resourceType: 'issue',
          resourceId: 'iss_1',
          name: 'shot.png',
          contentType: 'image/png',
          sizeBytes: 12,
          status: 'ready',
          addedByUserId: 'usr_1',
          createdAt: 1788400000,
        },
      ],
      commentAttachments: [],
      truncated: false,
      unavailableCount: 0,
    })
    expect(issuesApi.resolveIssue).toHaveBeenCalledWith('tnt_1', 'PROJ-12')
    expect(listLinks).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: 'org_1',
        resourceType: 'issue',
        resourceId: 'iss_1',
      })
    )
  })

  it('reports tenant-not-found without touching storage', async () => {
    tenantsApi.resolveTenant.mockResolvedValue(null)
    const listLinks = vi.fn()
    const storage = storageStub({ listLinks })

    const result = await list(
      'org_missing',
      { resourceType: 'issue', resourceId: 'iss_1' },
      null,
      storage
    )

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/tenant-not-found')
    expect(listLinks).not.toHaveBeenCalled()
  })

  it('rejects a deleted issue without touching storage', async () => {
    issuesApi.resolveIssue.mockResolvedValue({
      id: 'iss_1',
      deletedAt: 1788400000,
    })
    const listLinks = vi.fn()
    const storage = storageStub({ listLinks })

    const result = await list(
      'org_1',
      { resourceType: 'issue', resourceId: 'iss_1' },
      null,
      storage
    )

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/issue-not-found')
    expect(listLinks).not.toHaveBeenCalled()
  })

  it('counts unreadable files instead of failing the list', async () => {
    issuesApi.resolveIssue.mockResolvedValue({
      id: 'iss_1',
      deletedAt: null,
    })
    const storage = storageStub({
      listLinks: async () => ({ data: [link('file_1')], error: null }),
      retrieveFile: async () => ({
        data: null,
        error: { code: 'projects/record-attachment-unavailable' as const },
      }),
    })

    const result = await list(
      'org_1',
      { resourceType: 'issue', resourceId: 'iss_1' },
      null,
      storage
    )

    expect(result.error).toBeNull()
    expect(result.data?.attachments).toEqual([])
    expect(result.data?.unavailableCount).toBe(1)
    expect(result.data?.truncated).toBe(false)
  })

  it('truncates metadata fan-out at the entry cap', async () => {
    issuesApi.resolveIssue.mockResolvedValue({
      id: 'iss_1',
      deletedAt: null,
    })
    const links = Array.from({ length: 105 }, (_, index) =>
      link(`file_${index}`)
    )
    const retrieveFile = vi.fn(async ({ fileId }: { fileId: string }) => ({
      data: {
        id: fileId,
        name: `${fileId}.png`,
        contentType: 'image/png',
        sizeBytes: 12,
        status: 'ready' as const,
      },
      error: null,
    }))
    const storage = storageStub({
      listLinks: async () => ({ data: links, error: null }),
      retrieveFile,
    })

    const result = await list(
      'org_1',
      { resourceType: 'issue', resourceId: 'iss_1' },
      null,
      storage
    )

    expect(result.error).toBeNull()
    expect(result.data?.attachments).toHaveLength(100)
    expect(result.data?.truncated).toBe(true)
    expect(retrieveFile).toHaveBeenCalledTimes(100)
  })

  it('collects comment attachments when requested for an issue', async () => {
    issuesApi.resolveIssue.mockResolvedValue({
      id: 'iss_1',
      deletedAt: null,
    })
    commentsApi.list.mockResolvedValue({
      data: {
        items: [{ id: 'cmt_1', issueId: 'iss_1' }],
        hasMore: false,
        totalCount: 1,
      },
      error: null,
    })
    const listLinks = vi.fn(async (input: { resourceId: string }) => ({
      data: input.resourceId === 'cmt_1' ? [link('file_9')] : [],
      error: null,
    }))
    const storage = storageStub({ listLinks })

    const result = await list(
      'org_1',
      { resourceType: 'issue', resourceId: 'iss_1', includeComments: true },
      null,
      storage
    )

    expect(result.error).toBeNull()
    expect(result.data?.attachments).toEqual([])
    expect(result.data?.commentAttachments).toHaveLength(1)
    expect(result.data?.commentAttachments[0]?.commentId).toBe('cmt_1')
    expect(result.data?.commentAttachments[0]?.attachments[0]?.fileId).toBe(
      'file_9'
    )
    expect(result.data?.truncated).toBe(false)
  })

  it('resolves milestones through the work-structure module', async () => {
    workStructureApi.resolveMilestoneById.mockResolvedValue({ id: 'ms_1' })
    const listLinks = vi.fn(async () => ({ data: [], error: null }))
    const storage = storageStub({ listLinks })

    const result = await list(
      'org_1',
      { resourceType: 'milestone', resourceId: 'ms_1' },
      null,
      storage
    )

    expect(result.error).toBeNull()
    expect(workStructureApi.resolveMilestoneById).toHaveBeenCalledWith(
      'tnt_1',
      'ms_1'
    )
    expect(listLinks).toHaveBeenCalledWith(
      expect.objectContaining({ resourceType: 'milestone', resourceId: 'ms_1' })
    )
  })

  it('maps comment resolution failures without touching storage', async () => {
    commentsApi.retrieveById.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/comment-not-found',
        message: 'The comment could not be found.',
        httpStatus: 404,
      },
    })
    const listLinks = vi.fn()
    const storage = storageStub({ listLinks })

    const result = await list(
      'org_1',
      { resourceType: 'comment', resourceId: 'cmt_1' },
      null,
      storage
    )

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/comment-not-found')
    expect(commentsApi.retrieveById).toHaveBeenCalledWith('org_1', 'cmt_1')
    expect(listLinks).not.toHaveBeenCalled()
  })
})

describe('record attachment content', () => {
  it('returns bytes only for a file linked to the record', async () => {
    issuesApi.resolveIssue.mockResolvedValue({
      id: 'iss_1',
      deletedAt: null,
    })
    const storage = storageStub({
      listLinks: async () => ({ data: [link('file_1')], error: null }),
    })

    const result = await readContent(
      'org_1',
      'file_1',
      { resourceType: 'issue', resourceId: 'iss_1' },
      null,
      storage
    )

    expect(result.error).toBeNull()
    expect(result.data?.fileId).toBe('file_1')
    expect(result.data?.contentType).toBe('image/png')
    expect(result.data?.bytes).toEqual(Buffer.from('bytes'))
  })

  it('rejects a file that is not linked to the record', async () => {
    issuesApi.resolveIssue.mockResolvedValue({
      id: 'iss_1',
      deletedAt: null,
    })
    const readBytes = vi.fn()
    const storage = storageStub({
      listLinks: async () => ({ data: [link('file_1')], error: null }),
      readBytes,
    })

    const result = await readContent(
      'org_1',
      'file_other',
      { resourceType: 'issue', resourceId: 'iss_1' },
      null,
      storage
    )

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/record-attachment-not-found')
    expect(readBytes).not.toHaveBeenCalled()
  })

  it('refuses bytes for a file that is not ready', async () => {
    issuesApi.resolveIssue.mockResolvedValue({
      id: 'iss_1',
      deletedAt: null,
    })
    const readBytes = vi.fn()
    const storage = storageStub({
      listLinks: async () => ({ data: [link('file_1')], error: null }),
      retrieveFile: async ({ fileId }: { fileId: string }) => ({
        data: {
          id: fileId,
          name: 'shot.png',
          contentType: 'image/png',
          sizeBytes: 12,
          status: 'pending' as const,
        },
        error: null,
      }),
      readBytes,
    })

    const result = await readContent(
      'org_1',
      'file_1',
      { resourceType: 'issue', resourceId: 'iss_1' },
      null,
      storage
    )

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/record-attachment-unavailable')
    expect(readBytes).not.toHaveBeenCalled()
  })

  it('maps oversized bytes to the too-large error', async () => {
    issuesApi.resolveIssue.mockResolvedValue({
      id: 'iss_1',
      deletedAt: null,
    })
    const storage = storageStub({
      listLinks: async () => ({ data: [link('file_1')], error: null }),
      readBytes: async () => ({
        data: null,
        error: { code: 'projects/record-attachment-too-large' as const },
      }),
    })

    const result = await readContent(
      'org_1',
      'file_1',
      { resourceType: 'issue', resourceId: 'iss_1' },
      null,
      storage
    )

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/record-attachment-too-large')
  })
})
