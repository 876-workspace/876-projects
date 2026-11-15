import { beforeEach, describe, expect, it, vi } from 'vitest'

const { tenantsApi, issuesApi, projectsApi, workStructureApi, commentsApi } =
  vi.hoisted(() => ({
    tenantsApi: { resolveTenant: vi.fn() },
    issuesApi: { resolveIssue: vi.fn() },
    projectsApi: { resolveProject: vi.fn() },
    workStructureApi: {
      resolveGoalById: vi.fn(),
      resolveTaskListById: vi.fn(),
    },
    commentsApi: { list: vi.fn(), retrieveById: vi.fn() },
  }))

vi.mock('../../tenants/index.js', () => tenantsApi)
vi.mock('../../issues/index.js', () => issuesApi)
vi.mock('../../projects/index.js', () => projectsApi)
vi.mock('../../work-structure/index.js', () => workStructureApi)
vi.mock('../../comments/index.js', () => commentsApi)

const { list, readContent, sliceTextWindow } =
  await import('../record-attachments.service.js')
import {
  compareAttachmentLinks,
  type AttachmentStorage,
  type LinkWithFile,
} from '../record-attachments.storage.js'

function storageStub(
  overrides: Partial<AttachmentStorage> = {}
): AttachmentStorage {
  const stub: AttachmentStorage = {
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
    listLinksForResources: async (input) => {
      const byResource = new Map<string, LinkWithFile[]>()
      for (const resourceId of input.resourceIds) {
        const listed = await stub.listLinks({
          organizationId: input.organizationId,
          actorUserId: input.actorUserId,
          resourceType: input.resourceType,
          resourceId,
        })
        if (listed.error !== null) return { data: null, error: listed.error }
        const entries: LinkWithFile[] = []
        for (const link of [...listed.data].sort(compareAttachmentLinks)) {
          const found = await stub.retrieveFile({
            organizationId: input.organizationId,
            actorUserId: input.actorUserId,
            fileId: link.fileId,
          })
          entries.push({
            link,
            file: found.error === null ? found.data : null,
          })
        }
        byResource.set(resourceId, entries)
      }
      return { data: { byResource, exhausted: null }, error: null }
    },
    ...overrides,
  }
  return stub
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
          inspectability: 'inspectable',
          addedByUserId: 'usr_1',
          createdAt: 1788400000,
        },
      ],
      commentAttachments: [],
      truncated: false,
      truncationReason: null,
      nextCursor: null,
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
    expect(result.data?.truncationReason).toBe('entry-limit')
    expect(result.data?.nextCursor).toEqual(expect.any(String))
    // The adapter resolves the resource's links; the service slices
    // entries, so every link's file is fetched once.
    expect(retrieveFile).toHaveBeenCalledTimes(105)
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

  it('resolves goals through the work-structure module', async () => {
    workStructureApi.resolveGoalById.mockResolvedValue({ id: 'ms_1' })
    const listLinks = vi.fn(async () => ({ data: [], error: null }))
    const storage = storageStub({ listLinks })

    const result = await list(
      'org_1',
      { resourceType: 'goal', resourceId: 'ms_1' },
      null,
      storage
    )

    expect(result.error).toBeNull()
    expect(workStructureApi.resolveGoalById).toHaveBeenCalledWith(
      'tnt_1',
      'ms_1'
    )
    expect(listLinks).toHaveBeenCalledWith(
      expect.objectContaining({ resourceType: 'goal', resourceId: 'ms_1' })
    )
  })

  it('rejects an issue from another tenant without touching storage', async () => {
    tenantsApi.resolveTenant.mockResolvedValue({
      id: 'tnt_2',
      organizationId: 'org_2',
    })
    issuesApi.resolveIssue.mockResolvedValue(null)
    const listLinks = vi.fn()
    const storage = storageStub({ listLinks })

    const result = await list(
      'org_2',
      { resourceType: 'issue', resourceId: 'PROJ-12' },
      null,
      storage
    )

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/issue-not-found')
    expect(tenantsApi.resolveTenant).toHaveBeenCalledWith('org_2')
    expect(issuesApi.resolveIssue).toHaveBeenCalledWith('tnt_2', 'PROJ-12')
    expect(listLinks).not.toHaveBeenCalled()
  })

  it('rejects an unknown project without touching storage', async () => {
    projectsApi.resolveProject.mockResolvedValue(null)
    const listLinks = vi.fn()
    const storage = storageStub({ listLinks })

    const result = await list(
      'org_1',
      { resourceType: 'project', resourceId: 'UNKNOWN' },
      null,
      storage
    )

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/project-not-found')
    expect(projectsApi.resolveProject).toHaveBeenCalledWith('tnt_1', 'UNKNOWN')
    expect(listLinks).not.toHaveBeenCalled()
  })

  it('rejects a deleted goal without touching storage', async () => {
    workStructureApi.resolveGoalById.mockResolvedValue(null)
    const listLinks = vi.fn()
    const storage = storageStub({ listLinks })

    const result = await list(
      'org_1',
      { resourceType: 'goal', resourceId: 'ms_gone' },
      null,
      storage
    )

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/goal-not-found')
    expect(workStructureApi.resolveGoalById).toHaveBeenCalledWith(
      'tnt_1',
      'ms_gone'
    )
    expect(listLinks).not.toHaveBeenCalled()
  })

  it('rejects a deleted task list without touching storage', async () => {
    workStructureApi.resolveTaskListById.mockResolvedValue(null)
    const listLinks = vi.fn()
    const storage = storageStub({ listLinks })

    const result = await list(
      'org_1',
      { resourceType: 'task-list', resourceId: 'tl_gone' },
      null,
      storage
    )

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/task-list-not-found')
    expect(workStructureApi.resolveTaskListById).toHaveBeenCalledWith(
      'tnt_1',
      'tl_gone'
    )
    expect(listLinks).not.toHaveBeenCalled()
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

describe('record attachment pagination', () => {
  type StoredLink = {
    id: string
    fileId: string
    createdBy: string
    createdAt: number
  }

  function issueLinks(count: number, start = 0): StoredLink[] {
    return Array.from({ length: count }, (_, index) => {
      const fileId = `file_${String(start + index).padStart(3, '0')}`
      return link(fileId)
    })
  }

  function mockIssueWith(links: Record<string, StoredLink[]>) {
    issuesApi.resolveIssue.mockResolvedValue({ id: 'iss_1', deletedAt: null })
    const listLinks = vi.fn(async (input: { resourceId: string }) => ({
      data: links[input.resourceId] ?? [],
      error: null,
    }))
    return storageStub({ listLinks })
  }

  function mockCommentPages(ids: string[]) {
    commentsApi.list.mockImplementation(
      async (
        _org: string,
        _issue: string,
        query?: { starting_after?: string }
      ) => {
        const start =
          query?.starting_after === undefined
            ? 0
            : ids.indexOf(query.starting_after) + 1
        const items = ids
          .slice(start, start + 100)
          .map((id) => ({ id, issueId: 'iss_1' }))
        return {
          data: {
            items,
            hasMore: start + items.length < ids.length,
            totalCount: ids.length,
          },
          error: null,
        }
      }
    )
  }

  function entryFileIds(data: {
    attachments: Array<{ fileId: string }>
    commentAttachments: Array<{ attachments: Array<{ fileId: string }> }>
  }): string[] {
    return [
      ...data.attachments.map((entry) => entry.fileId),
      ...data.commentAttachments.flatMap((group) =>
        group.attachments.map((entry) => entry.fileId)
      ),
    ]
  }

  it.each([0, 99, 100, 101])(
    'pages %i direct attachments with exact completion state',
    async (count) => {
      const storage = mockIssueWith({ iss_1: issueLinks(count) })

      const first = await list(
        'org_1',
        { resourceType: 'issue', resourceId: 'iss_1' },
        null,
        storage
      )

      expect(first.error).toBeNull()
      if (count > 100) {
        expect(first.data?.attachments).toHaveLength(100)
        expect(first.data?.truncated).toBe(true)
        expect(first.data?.truncationReason).toBe('entry-limit')
        expect(first.data?.nextCursor).toEqual(expect.any(String))

        const second = await list(
          'org_1',
          {
            resourceType: 'issue',
            resourceId: 'iss_1',
            cursor: first.data?.nextCursor ?? undefined,
          },
          null,
          storage
        )
        expect(second.error).toBeNull()
        expect(second.data?.attachments).toHaveLength(count - 100)
        expect(second.data?.truncated).toBe(false)
        expect(second.data?.nextCursor).toBeNull()
        const seen = [
          ...entryFileIds(first.data!),
          ...entryFileIds(second.data!),
        ]
        expect(new Set(seen).size).toBe(count)
      } else {
        expect(first.data?.attachments).toHaveLength(count)
        expect(first.data?.truncated).toBe(false)
        expect(first.data?.truncationReason).toBeNull()
        expect(first.data?.nextCursor).toBeNull()
      }
    }
  )

  it('honors an explicit entry limit across pages', async () => {
    const storage = mockIssueWith({ iss_1: issueLinks(10) })

    const first = await list(
      'org_1',
      { resourceType: 'issue', resourceId: 'iss_1', limit: 5 },
      null,
      storage
    )
    expect(first.error).toBeNull()
    expect(first.data?.attachments).toHaveLength(5)
    expect(first.data?.truncated).toBe(true)

    const second = await list(
      'org_1',
      {
        resourceType: 'issue',
        resourceId: 'iss_1',
        limit: 5,
        cursor: first.data?.nextCursor ?? undefined,
      },
      null,
      storage
    )
    expect(second.error).toBeNull()
    expect(second.data?.attachments).toHaveLength(5)
    expect(second.data?.truncated).toBe(false)
    expect([
      ...entryFileIds(first.data!),
      ...entryFileIds(second.data!),
    ]).toHaveLength(10)
  })

  it('streams direct links before comment links across the phase boundary', async () => {
    const storage = mockIssueWith({
      iss_1: issueLinks(2),
      cmt_1: [link('file_c1')],
    })
    mockCommentPages(['cmt_1'])

    const first = await list(
      'org_1',
      {
        resourceType: 'issue',
        resourceId: 'iss_1',
        includeComments: true,
        limit: 2,
      },
      null,
      storage
    )
    expect(first.error).toBeNull()
    expect(entryFileIds(first.data!)).toEqual(['file_000', 'file_001'])
    expect(first.data?.truncated).toBe(true)

    const second = await list(
      'org_1',
      {
        resourceType: 'issue',
        resourceId: 'iss_1',
        includeComments: true,
        limit: 2,
        cursor: first.data?.nextCursor ?? undefined,
      },
      null,
      storage
    )
    expect(second.error).toBeNull()
    expect(second.data?.attachments).toEqual([])
    expect(second.data?.commentAttachments).toHaveLength(1)
    expect(second.data?.commentAttachments[0]?.commentId).toBe('cmt_1')
    expect(entryFileIds(second.data!)).toEqual(['file_c1'])
    expect(second.data?.truncated).toBe(false)
  })

  it('repeats a comment group when its attachments span pages', async () => {
    const storage = mockIssueWith({
      iss_1: [],
      cmt_1: issueLinks(5),
    })
    mockCommentPages(['cmt_1'])

    const first = await list(
      'org_1',
      {
        resourceType: 'issue',
        resourceId: 'iss_1',
        includeComments: true,
        limit: 3,
      },
      null,
      storage
    )
    expect(first.error).toBeNull()
    expect(first.data?.commentAttachments).toHaveLength(1)
    expect(entryFileIds(first.data!)).toHaveLength(3)
    expect(first.data?.truncated).toBe(true)

    const second = await list(
      'org_1',
      {
        resourceType: 'issue',
        resourceId: 'iss_1',
        includeComments: true,
        limit: 3,
        cursor: first.data?.nextCursor ?? undefined,
      },
      null,
      storage
    )
    expect(second.error).toBeNull()
    // Same group id: clients merge by commentId.
    expect(second.data?.commentAttachments).toHaveLength(1)
    expect(second.data?.commentAttachments[0]?.commentId).toBe('cmt_1')
    expect(entryFileIds(second.data!)).toHaveLength(2)
    expect(second.data?.truncated).toBe(false)
    expect([
      ...entryFileIds(first.data!),
      ...entryFileIds(second.data!),
    ]).toHaveLength(5)
  })

  it('ignores a stale link skip when the resume target is deleted', async () => {
    issuesApi.resolveIssue.mockResolvedValue({ id: 'iss_1', deletedAt: null })
    const storage = mockIssueWith({
      iss_1: [],
      cmt_1: [
        {
          id: 'rlink_1a',
          fileId: 'file_1a',
          createdBy: 'usr_1',
          createdAt: 100,
        },
        {
          id: 'rlink_1b',
          fileId: 'file_1b',
          createdBy: 'usr_1',
          createdAt: 300,
        },
      ],
      cmt_2: [
        { id: 'rlink_2', fileId: 'file_2', createdBy: 'usr_1', createdAt: 50 },
      ],
    })
    let visible = ['cmt_1', 'cmt_2']
    commentsApi.list.mockImplementation(
      async (
        _org: string,
        _issue: string,
        query?: { starting_after?: string }
      ) => {
        const start =
          query?.starting_after === undefined
            ? 0
            : visible.indexOf(query.starting_after) + 1
        const items = visible
          .slice(start, start + 100)
          .map((id) => ({ id, issueId: 'iss_1' }))
        return {
          data: {
            items,
            hasMore: start + items.length < visible.length,
            totalCount: visible.length,
          },
          error: null,
        }
      }
    )
    const base = {
      resourceType: 'issue' as const,
      resourceId: 'iss_1',
      includeComments: true,
      limit: 1,
    }

    const first = await list('org_1', base, null, storage)
    expect(first.error).toBeNull()
    expect(entryFileIds(first.data!)).toEqual(['file_1a'])
    expect(first.data?.truncated).toBe(true)

    // The resume target vanishes; its successor's older link must still
    // surface instead of falling under the stale skip.
    visible = ['cmt_2']
    const second = await list(
      'org_1',
      { ...base, cursor: first.data?.nextCursor ?? undefined },
      null,
      storage
    )
    expect(second.error).toBeNull()
    expect(entryFileIds(second.data!)).toEqual(['file_2'])
    expect(second.data?.truncated).toBe(false)
  })

  it('ignores a stale link skip when a later resume target is deleted', async () => {
    issuesApi.resolveIssue.mockResolvedValue({ id: 'iss_1', deletedAt: null })
    const storage = mockIssueWith({
      iss_1: [],
      cmt_1: [
        { id: 'rlink_1', fileId: 'file_1', createdBy: 'usr_1', createdAt: 100 },
      ],
      cmt_2: [
        {
          id: 'rlink_2a',
          fileId: 'file_2a',
          createdBy: 'usr_1',
          createdAt: 100,
        },
        {
          id: 'rlink_2b',
          fileId: 'file_2b',
          createdBy: 'usr_1',
          createdAt: 300,
        },
      ],
      cmt_3: [
        { id: 'rlink_3', fileId: 'file_3', createdBy: 'usr_1', createdAt: 50 },
      ],
    })
    let visible = ['cmt_1', 'cmt_2', 'cmt_3']
    commentsApi.list.mockImplementation(
      async (
        _org: string,
        _issue: string,
        query?: { starting_after?: string }
      ) => {
        const start =
          query?.starting_after === undefined
            ? 0
            : visible.indexOf(query.starting_after) + 1
        const items = visible
          .slice(start, start + 100)
          .map((id) => ({ id, issueId: 'iss_1' }))
        return {
          data: {
            items,
            hasMore: start + items.length < visible.length,
            totalCount: visible.length,
          },
          error: null,
        }
      }
    )
    const base = {
      resourceType: 'issue' as const,
      resourceId: 'iss_1',
      includeComments: true,
      limit: 2,
    }

    const first = await list('org_1', base, null, storage)
    expect(first.error).toBeNull()
    expect(entryFileIds(first.data!)).toEqual(['file_1', 'file_2a'])
    expect(first.data?.truncated).toBe(true)

    // The mid-stream resume target vanishes; the scan continues after
    // the surviving boundary with the dangling skip unmatched.
    visible = ['cmt_1', 'cmt_3']
    const second = await list(
      'org_1',
      { ...base, cursor: first.data?.nextCursor ?? undefined },
      null,
      storage
    )
    expect(second.error).toBeNull()
    expect(entryFileIds(second.data!)).toEqual(['file_3'])
    expect(second.data?.truncated).toBe(false)
  })

  it('reconstructs the full stream by following every cursor', async () => {
    const links: Record<string, StoredLink[]> = {
      iss_1: issueLinks(5),
      cmt_1: issueLinks(3, 100),
      cmt_2: [],
      cmt_3: issueLinks(4, 200),
    }
    const storage = mockIssueWith(links)
    mockCommentPages(['cmt_1', 'cmt_2', 'cmt_3'])
    const base = {
      resourceType: 'issue' as const,
      resourceId: 'iss_1',
      includeComments: true,
    }

    const reference = await list('org_1', base, null, storage)
    expect(reference.error).toBeNull()
    expect(reference.data?.truncated).toBe(false)

    const seen: string[] = []
    let unavailable = 0
    let cursor: string | undefined
    let pages = 0
    for (;;) {
      pages += 1
      if (pages > 10) throw new Error('cursor walk did not terminate')
      const page = await list(
        'org_1',
        { ...base, limit: 4, ...(cursor ? { cursor } : {}) },
        null,
        storage
      )
      expect(page.error).toBeNull()
      seen.push(...entryFileIds(page.data!))
      unavailable += page.data!.unavailableCount
      if (!page.data!.truncated) break
      expect(page.data!.nextCursor).toEqual(expect.any(String))
      cursor = page.data!.nextCursor ?? undefined
    }

    expect(seen).toEqual(entryFileIds(reference.data!))
    expect(unavailable).toBe(reference.data!.unavailableCount)
    expect(new Set(seen).size).toBe(seen.length)
  })

  it('advances past unavailable files without replaying them', async () => {
    const storage = mockIssueWith({ iss_1: issueLinks(4) })
    const inner = storage.retrieveFile.bind(storage)
    storage.retrieveFile = (async (input: { fileId: string }) => {
      if (input.fileId === 'file_001')
        return {
          data: null,
          error: { code: 'projects/record-attachment-unavailable' as const },
        }
      return inner(input as never) as never
    }) as typeof storage.retrieveFile

    const first = await list(
      'org_1',
      { resourceType: 'issue', resourceId: 'iss_1', limit: 2 },
      null,
      storage
    )
    expect(first.error).toBeNull()
    expect(entryFileIds(first.data!)).toEqual(['file_000', 'file_002'])
    expect(first.data?.unavailableCount).toBe(1)
    expect(first.data?.truncated).toBe(true)

    const second = await list(
      'org_1',
      {
        resourceType: 'issue',
        resourceId: 'iss_1',
        limit: 2,
        cursor: first.data?.nextCursor ?? undefined,
      },
      null,
      storage
    )
    expect(second.error).toBeNull()
    expect(entryFileIds(second.data!)).toEqual(['file_003'])
    expect(second.data?.unavailableCount).toBe(0)
    expect(second.data?.truncated).toBe(false)
  })

  it('rejects cursors that are malformed, foreign, or rebound', async () => {
    const storage = mockIssueWith({ iss_1: issueLinks(101) })
    mockCommentPages([])

    const first = await list(
      'org_1',
      { resourceType: 'issue', resourceId: 'iss_1' },
      null,
      storage
    )
    expect(first.data?.nextCursor).toEqual(expect.any(String))
    const cursor = first.data!.nextCursor!
    const decoded = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8')
    ) as Record<string, unknown>
    expect(decoded).not.toHaveProperty('v')
    const versionedCursor = Buffer.from(
      JSON.stringify({ v: 1, ...decoded }),
      'utf8'
    ).toString('base64url')

    for (const tampered of [
      'definitely-not-a-cursor',
      cursor.slice(0, -4) + 'AAAA',
      versionedCursor,
    ]) {
      const rejected = await list(
        'org_1',
        { resourceType: 'issue', resourceId: 'iss_1', cursor: tampered },
        null,
        storage
      )
      expect(rejected.data).toBeNull()
      expect(rejected.error?.code).toBe('invalid_cursor')
    }

    // Same cursor, another record.
    issuesApi.resolveIssue.mockResolvedValue({ id: 'iss_2', deletedAt: null })
    const foreign = await list(
      'org_1',
      { resourceType: 'issue', resourceId: 'PROJ-2', cursor },
      null,
      storage
    )
    expect(foreign.data).toBeNull()
    expect(foreign.error?.code).toBe('invalid_cursor')

    // Same cursor, rebound includeComments.
    issuesApi.resolveIssue.mockResolvedValue({ id: 'iss_1', deletedAt: null })
    const rebound = await list(
      'org_1',
      {
        resourceType: 'issue',
        resourceId: 'iss_1',
        includeComments: true,
        cursor,
      },
      null,
      storage
    )
    expect(rebound.data).toBeNull()
    expect(rebound.error?.code).toBe('invalid_cursor')
  })

  it('re-resolves the record on every continuation request', async () => {
    const storage = mockIssueWith({ iss_1: issueLinks(101) })
    issuesApi.resolveIssue.mockResolvedValue({ id: 'iss_1', deletedAt: null })

    const first = await list(
      'org_1',
      { resourceType: 'issue', resourceId: 'iss_1' },
      null,
      storage
    )
    const cursor = first.data!.nextCursor!

    issuesApi.resolveIssue.mockResolvedValue({ id: 'iss_1', deletedAt: 1 })
    const resumed = await list(
      'org_1',
      { resourceType: 'issue', resourceId: 'iss_1', cursor },
      null,
      storage
    )
    expect(resumed.data).toBeNull()
    expect(resumed.error?.code).toBe('projects/issue-not-found')
  })

  it('returns a continuation when the Storage scan exhausts its budget', async () => {
    const storage = mockIssueWith({ iss_1: issueLinks(5) })
    const inner = storage.listLinksForResources.bind(storage)
    let calls = 0
    storage.listLinksForResources = (async (
      input: Parameters<typeof storage.listLinksForResources>[0]
    ) => {
      calls += 1
      const result = await inner(input)
      if (calls > 1 || result.error !== null) return result
      const entries = result.data.byResource.get('iss_1') ?? []
      return {
        data: {
          byResource: new Map([['iss_1', entries.slice(0, 2)]]),
          exhausted: 'scan-budget' as const,
        },
        error: null,
      }
    }) as typeof storage.listLinksForResources

    const first = await list(
      'org_1',
      { resourceType: 'issue', resourceId: 'iss_1' },
      null,
      storage
    )
    expect(first.error).toBeNull()
    expect(entryFileIds(first.data!)).toEqual(['file_000', 'file_001'])
    expect(first.data?.truncated).toBe(true)
    expect(first.data?.truncationReason).toBe('scan-budget')
    expect(first.data?.nextCursor).toEqual(expect.any(String))

    const second = await list(
      'org_1',
      {
        resourceType: 'issue',
        resourceId: 'iss_1',
        cursor: first.data?.nextCursor ?? undefined,
      },
      null,
      storage
    )
    expect(second.error).toBeNull()
    expect(entryFileIds(second.data!)).toEqual([
      'file_002',
      'file_003',
      'file_004',
    ])
    expect(second.data?.truncated).toBe(false)
  })

  it('names the deadline when the scan stops for time', async () => {
    const storage = mockIssueWith({ iss_1: issueLinks(3) })
    const inner = storage.listLinksForResources.bind(storage)
    let calls = 0
    storage.listLinksForResources = (async (
      input: Parameters<typeof storage.listLinksForResources>[0]
    ) => {
      calls += 1
      const result = await inner(input)
      if (calls > 1 || result.error !== null) return result
      const entries = result.data.byResource.get('iss_1') ?? []
      return {
        data: {
          byResource: new Map([['iss_1', entries.slice(0, 1)]]),
          exhausted: 'deadline' as const,
        },
        error: null,
      }
    }) as typeof storage.listLinksForResources

    const result = await list(
      'org_1',
      { resourceType: 'issue', resourceId: 'iss_1' },
      null,
      storage
    )
    expect(result.error).toBeNull()
    expect(result.data?.truncated).toBe(true)
    expect(result.data?.truncationReason).toBe('deadline')
    expect(result.data?.nextCursor).toEqual(expect.any(String))
  })

  it('fails instead of returning a cursor that makes no progress', async () => {
    const storage = mockIssueWith({ iss_1: issueLinks(3) })
    storage.listLinksForResources = (async () => ({
      data: { byResource: new Map(), exhausted: 'scan-budget' as const },
      error: null,
    })) as typeof storage.listLinksForResources

    const result = await list(
      'org_1',
      { resourceType: 'issue', resourceId: 'iss_1' },
      null,
      storage
    )
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/internal-error')
  })

  it('clamps a non-positive limit to a single entry', async () => {
    const storage = mockIssueWith({ iss_1: issueLinks(3) })

    const result = await list(
      'org_1',
      { resourceType: 'issue', resourceId: 'iss_1', limit: 0 },
      null,
      storage
    )
    expect(result.error).toBeNull()
    expect(entryFileIds(result.data!)).toEqual(['file_000'])
    expect(result.data?.truncated).toBe(true)
    expect(result.data?.truncationReason).toBe('entry-limit')
  })

  it('fails loudly when a resumed comments scan makes no progress', async () => {
    const storage = mockIssueWith({
      iss_1: [],
      cmt_1: [link('file_c1')],
      cmt_2: [link('file_c2')],
    })
    mockCommentPages(['cmt_1', 'cmt_2'])
    const base = {
      resourceType: 'issue' as const,
      resourceId: 'iss_1',
      includeComments: true,
      limit: 1,
    }

    const first = await list('org_1', base, null, storage)
    expect(first.error).toBeNull()
    expect(entryFileIds(first.data!)).toEqual(['file_c1'])
    expect(first.data?.truncated).toBe(true)

    // Every Storage fetch now exhausts before returning links. The
    // resume cannot advance past its own position, so it must fail
    // instead of minting a stagnant cursor.
    storage.listLinksForResources = (async () => ({
      data: { byResource: new Map(), exhausted: 'scan-budget' as const },
      error: null,
    })) as typeof storage.listLinksForResources

    const resumed = await list(
      'org_1',
      { ...base, cursor: first.data?.nextCursor ?? undefined },
      null,
      storage
    )
    expect(resumed.data).toBeNull()
    expect(resumed.error?.code).toBe('projects/internal-error')
  })

  it('advances past fully scanned comments when a later fetch exhausts', async () => {
    const ids = Array.from({ length: 101 }, (_, index) => `cmt_${index}`)
    const storage = mockIssueWith({ iss_1: [] })
    mockCommentPages(ids)
    const inner = storage.listLinksForResources.bind(storage)
    let calls = 0
    storage.listLinksForResources = (async (
      input: Parameters<typeof storage.listLinksForResources>[0]
    ) => {
      calls += 1
      // Direct fetch and first comment page complete; only the second
      // comment page exhausts before returning links.
      if (calls === 3)
        return {
          data: { byResource: new Map(), exhausted: 'scan-budget' as const },
          error: null,
        }
      return inner(input)
    }) as typeof storage.listLinksForResources

    const first = await list(
      'org_1',
      { resourceType: 'issue', resourceId: 'iss_1', includeComments: true },
      null,
      storage
    )
    expect(first.error).toBeNull()
    expect(first.data?.truncated).toBe(true)
    expect(first.data?.truncationReason).toBe('scan-budget')
    expect(first.data?.nextCursor).toEqual(expect.any(String))

    const second = await list(
      'org_1',
      {
        resourceType: 'issue',
        resourceId: 'iss_1',
        includeComments: true,
        cursor: first.data?.nextCursor ?? undefined,
      },
      null,
      storage
    )
    expect(second.error).toBeNull()
    expect(second.data?.truncated).toBe(false)
    // The resume continues after the 100 fully scanned comments.
    expect(commentsApi.list).toHaveBeenLastCalledWith(
      'org_1',
      'iss_1',
      expect.objectContaining({ starting_after: 'cmt_99' })
    )
  })

  it('caps the comment scan independently of the entry limit', async () => {
    const ids = Array.from({ length: 150 }, (_, index) => `cmt_${index}`)
    const storage = mockIssueWith({ iss_1: [] })
    mockCommentPages(ids)

    const first = await list(
      'org_1',
      { resourceType: 'issue', resourceId: 'iss_1', includeComments: true },
      null,
      storage,
      { maxScannedComments: 120 }
    )
    expect(first.error).toBeNull()
    expect(first.data?.truncated).toBe(true)
    expect(first.data?.truncationReason).toBe('scan-budget')
    expect(first.data?.nextCursor).toEqual(expect.any(String))

    const second = await list(
      'org_1',
      {
        resourceType: 'issue',
        resourceId: 'iss_1',
        includeComments: true,
        cursor: first.data?.nextCursor ?? undefined,
      },
      null,
      storage,
      { maxScannedComments: 120 }
    )
    expect(second.error).toBeNull()
    expect(second.data?.truncated).toBe(false)
    // The resume continues after the 120th scanned comment.
    expect(commentsApi.list).toHaveBeenLastCalledWith(
      'org_1',
      'iss_1',
      expect.objectContaining({ starting_after: 'cmt_119' })
    )
  })

  it('skips the comment scan when comment attachments are not requested', async () => {
    const storage = mockIssueWith({ iss_1: issueLinks(1) })

    const result = await list(
      'org_1',
      { resourceType: 'issue', resourceId: 'iss_1' },
      null,
      storage
    )
    expect(result.error).toBeNull()
    expect(result.data?.truncated).toBe(false)
    expect(commentsApi.list).not.toHaveBeenCalled()
  })

  it('emits envelopes the SDK contract accepts', async () => {
    const { recordAttachmentListEnvelopeSchema } =
      await import('@876/projects/contracts')
    const storage = mockIssueWith({ iss_1: issueLinks(101) })

    const truncated = await list(
      'org_1',
      { resourceType: 'issue', resourceId: 'iss_1' },
      null,
      storage
    )
    expect(
      recordAttachmentListEnvelopeSchema.safeParse(truncated.data).success
    ).toBe(true)

    const complete = await list(
      'org_1',
      {
        resourceType: 'issue',
        resourceId: 'iss_1',
        cursor: truncated.data?.nextCursor ?? undefined,
      },
      null,
      storage
    )
    expect(
      recordAttachmentListEnvelopeSchema.safeParse(complete.data).success
    ).toBe(true)
  })
})

describe('sliceTextWindow', () => {
  it('serves a short file whole', () => {
    const bytes = Buffer.from('hello')
    expect(sliceTextWindow(bytes, 0, 96 * 1024)).toEqual({ start: 0, end: 5 })
  })

  it('cuts exact windows without drift', () => {
    const bytes = Buffer.alloc(20, 'a')
    expect(sliceTextWindow(bytes, 0, 10)).toEqual({ start: 0, end: 10 })
    expect(sliceTextWindow(bytes, 10, 10)).toEqual({ start: 10, end: 20 })
  })

  it('reconstructs the source across windows', () => {
    const bytes = Buffer.alloc(25, 'x')
    const seen: Buffer[] = []
    let offset = 0
    for (;;) {
      const { start, end } = sliceTextWindow(bytes, offset, 10)
      expect(start).toBe(offset)
      seen.push(bytes.subarray(start, end))
      if (end >= bytes.length) break
      offset = end
    }
    expect(Buffer.concat(seen)).toEqual(bytes)
  })

  it('backs off a split multibyte character', () => {
    const bytes = Buffer.from(`${'a'.repeat(9)}€b`)
    expect(sliceTextWindow(bytes, 0, 10)).toEqual({ start: 0, end: 9 })
    expect(sliceTextWindow(bytes, 9, 10)).toEqual({ start: 9, end: 13 })
    const first = bytes.subarray(0, 9).toString('utf8')
    const second = bytes.subarray(9, 13).toString('utf8')
    expect(first + second).toBe(`${'a'.repeat(9)}€b`)
    expect(first).not.toContain('�')
    expect(second).not.toContain('�')
  })

  it('backs off a split four-byte character', () => {
    const bytes = Buffer.from(`abcdefghi🎉j`)
    const first = sliceTextWindow(bytes, 0, 10)
    expect(first).toEqual({ start: 0, end: 9 })
    const second = sliceTextWindow(bytes, first.end, 10)
    expect(second).toEqual({ start: 9, end: 14 })
    expect(
      Buffer.concat([
        bytes.subarray(first.start, first.end),
        bytes.subarray(second.start, second.end),
      ]).toString('utf8')
    ).toBe(`abcdefghi🎉j`)
  })

  it('snaps an unaligned start forward', () => {
    const bytes = Buffer.from(`${'a'.repeat(9)}€b`)
    // Offset 10 lands inside the euro sign's continuation bytes.
    expect(sliceTextWindow(bytes, 10, 10)).toEqual({ start: 12, end: 13 })
  })

  it('clamps an offset past the end to an empty final window', () => {
    const bytes = Buffer.from('hello')
    expect(sliceTextWindow(bytes, 99, 10)).toEqual({ start: 5, end: 5 })
  })

  it('emits a whole character when the window is degenerate', () => {
    const bytes = Buffer.from('€x')
    expect(sliceTextWindow(bytes, 0, 1)).toEqual({ start: 0, end: 3 })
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

  it('rejects a file linked to another record in the same organization', async () => {
    issuesApi.resolveIssue.mockResolvedValue({
      id: 'iss_B',
      deletedAt: null,
    })
    const readBytes = vi.fn()
    const storage = storageStub({
      listLinks: async (input: { resourceId: string }) => ({
        data: input.resourceId === 'iss_A' ? [link('file_A')] : [],
        error: null,
      }),
      readBytes,
    })

    const result = await readContent(
      'org_1',
      'file_A',
      { resourceType: 'issue', resourceId: 'iss_B' },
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
    expect(result.error?.code).toBe('projects/record-attachment-not-ready')
    expect(readBytes).not.toHaveBeenCalled()
  })

  it('rejects unsupported types from metadata without downloading bytes', async () => {
    issuesApi.resolveIssue.mockResolvedValue({
      id: 'iss_1',
      deletedAt: null,
    })
    const readBytes = vi.fn()
    const retrieveFile = vi.fn(async ({ fileId }: { fileId: string }) => ({
      data: {
        id: fileId,
        name: 'spec.pdf',
        contentType: 'application/pdf',
        sizeBytes: 12,
        status: 'ready' as const,
      },
      error: null,
    }))
    const storage = storageStub({
      listLinks: async () => ({ data: [link('file_1')], error: null }),
      retrieveFile,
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
    expect(result.error?.code).toBe(
      'projects/record-attachment-unsupported-type'
    )
    expect(retrieveFile).toHaveBeenCalled()
    expect(readBytes).not.toHaveBeenCalled()
  })

  it('rejects oversized files from metadata without downloading bytes', async () => {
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
          name: 'huge.png',
          contentType: 'image/png',
          sizeBytes: 5 * 1024 * 1024,
          status: 'ready' as const,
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
    expect(result.error?.code).toBe('projects/record-attachment-too-large')
    expect(readBytes).not.toHaveBeenCalled()
  })

  it('reports terminal file states as unavailable without downloading', async () => {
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
          name: 'gone.png',
          contentType: 'image/png',
          sizeBytes: 12,
          status: 'failed' as const,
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

  it('exposes inspectability on listed rows', async () => {
    issuesApi.resolveIssue.mockResolvedValue({
      id: 'iss_1',
      deletedAt: null,
    })
    const storage = storageStub({
      listLinks: async () => ({
        data: [link('file_pdf'), link('file_pending')],
        error: null,
      }),
      retrieveFile: async ({ fileId }: { fileId: string }) => ({
        data: {
          id: fileId,
          name: fileId === 'file_pdf' ? 'spec.pdf' : 'shot.png',
          contentType: fileId === 'file_pdf' ? 'application/pdf' : 'image/png',
          sizeBytes: 12,
          status:
            fileId === 'file_pdf' ? ('ready' as const) : ('pending' as const),
        },
        error: null,
      }),
    })

    const result = await list(
      'org_1',
      { resourceType: 'issue', resourceId: 'iss_1' },
      null,
      storage
    )

    expect(result.error).toBeNull()
    expect(
      result.data?.attachments.map((entry) => [
        entry.fileId,
        entry.inspectability,
      ])
    ).toEqual([
      ['file_pdf', 'unsupported-type'],
      ['file_pending', 'not-ready'],
    ])
  })

  it('windows text by offset and ignores offsets for images', async () => {
    issuesApi.resolveIssue.mockResolvedValue({
      id: 'iss_1',
      deletedAt: null,
    })
    const text = 'line\n'.repeat(30000)
    const storage = storageStub({
      listLinks: async () => ({
        data: [link('file_log'), link('file_img')],
        error: null,
      }),
      retrieveFile: async ({ fileId }: { fileId: string }) => ({
        data: {
          id: fileId,
          name: fileId === 'file_log' ? 'app.log' : 'shot.png',
          contentType: fileId === 'file_log' ? 'text/plain' : 'image/png',
          sizeBytes: fileId === 'file_log' ? text.length : 4,
          status: 'ready' as const,
        },
        error: null,
      }),
      readBytes: async ({ fileId }: { fileId: string }) => ({
        data:
          fileId === 'file_log'
            ? Buffer.from(text)
            : Buffer.from([137, 80, 78, 71]),
        error: null,
      }),
    })

    const first = await readContent(
      'org_1',
      'file_log',
      { resourceType: 'issue', resourceId: 'iss_1' },
      null,
      storage
    )
    expect(first.error).toBeNull()
    expect(first.data?.startOffset).toBe(0)
    expect(first.data?.sizeBytes).toBe(text.length)
    expect(first.data?.bytes.byteLength).toBeLessThan(text.length)

    const offset = first.data!.startOffset + first.data!.bytes.byteLength
    const second = await readContent(
      'org_1',
      'file_log',
      { resourceType: 'issue', resourceId: 'iss_1', offset },
      null,
      storage
    )
    expect(second.error).toBeNull()
    expect(second.data?.startOffset).toBe(offset)
    expect(
      Buffer.concat([first.data!.bytes, second.data!.bytes]).toString('utf8')
    ).toBe(text)

    const image = await readContent(
      'org_1',
      'file_img',
      { resourceType: 'issue', resourceId: 'iss_1', offset: 2 },
      null,
      storage
    )
    expect(image.error).toBeNull()
    expect(image.data?.startOffset).toBe(0)
    expect(image.data?.bytes).toEqual(Buffer.from([137, 80, 78, 71]))
  })

  it('clamps text offsets past the end to an empty window', async () => {
    issuesApi.resolveIssue.mockResolvedValue({
      id: 'iss_1',
      deletedAt: null,
    })
    const storage = storageStub({
      listLinks: async () => ({ data: [link('file_1')], error: null }),
      retrieveFile: async ({ fileId }: { fileId: string }) => ({
        data: {
          id: fileId,
          name: 'note.txt',
          contentType: 'text/plain',
          sizeBytes: 5,
          status: 'ready' as const,
        },
        error: null,
      }),
      readBytes: async () => ({ data: Buffer.from('hello'), error: null }),
    })

    const result = await readContent(
      'org_1',
      'file_1',
      { resourceType: 'issue', resourceId: 'iss_1', offset: 99 },
      null,
      storage
    )
    expect(result.error).toBeNull()
    expect(result.data?.bytes).toEqual(Buffer.from([]))
    expect(result.data?.startOffset).toBe(5)
    expect(result.data?.sizeBytes).toBe(5)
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
