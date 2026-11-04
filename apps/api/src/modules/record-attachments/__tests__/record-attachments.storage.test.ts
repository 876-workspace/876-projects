import { describe, expect, it, vi } from 'vitest'

import {
  createAttachmentStorage,
  type AttachmentScanBudget,
  type ListLinksResult,
  type RetrieveFileResult,
  type StoredAttachmentFile,
  type StoredAttachmentLink,
} from '../record-attachments.storage.js'

function link(
  id: string,
  fileId: string,
  createdAt: number
): StoredAttachmentLink {
  return { id, fileId, createdBy: 'usr_1', createdAt }
}

function file(id: string): StoredAttachmentFile {
  return {
    id,
    name: `${id}.png`,
    contentType: 'image/png',
    sizeBytes: 128,
    status: 'ready',
  }
}

function budget(overrides: Partial<AttachmentScanBudget> = {}) {
  return {
    maxRequests: 1000,
    deadlineAt: Date.now() + 60_000,
    spentRequests: 0,
    ...overrides,
  }
}

/**
 * Counting fake for the single-resource Storage calls behind the
 * adapter. Tracks in-flight overlap so tests prove the concurrency
 * bound instead of trusting it.
 */
function fakeBase(
  links: Record<string, StoredAttachmentLink[]>,
  options: {
    delayMs?: number
    failList?: (resourceId: string) => boolean
    failFile?: (fileId: string) => boolean
  } = {}
) {
  let inFlight = 0
  let maxInFlight = 0
  const sleep =
    (options.delayMs ?? 0) > 0
      ? () => new Promise((resolve) => setTimeout(resolve, options.delayMs))
      : () => Promise.resolve()
  const track = async <T>(work: () => Promise<T>): Promise<T> => {
    inFlight += 1
    maxInFlight = Math.max(maxInFlight, inFlight)
    try {
      return await work()
    } finally {
      inFlight -= 1
    }
  }
  const listLinks = vi.fn(
    async (input: { resourceId: string }): Promise<ListLinksResult> =>
      track(async () => {
        await sleep()
        if (options.failList?.(input.resourceId))
          return {
            data: null,
            error: { code: 'projects/record-attachment-unavailable' },
          }
        return { data: links[input.resourceId] ?? [], error: null }
      })
  )
  const retrieveFile = vi.fn(
    async (input: { fileId: string }): Promise<RetrieveFileResult> =>
      track(async () => {
        await sleep()
        if (options.failFile?.(input.fileId))
          return {
            data: null,
            error: { code: 'projects/record-attachment-unavailable' },
          }
        return { data: file(input.fileId), error: null }
      })
  )
  return {
    base: { listLinks, retrieveFile },
    stats: () => ({ maxInFlight }),
  }
}

describe('record attachment storage adapter', () => {
  it('fans out with bounded concurrency and counts every request', async () => {
    const links: Record<string, StoredAttachmentLink[]> = {}
    const resourceIds: string[] = []
    for (let index = 0; index < 10; index += 1) {
      const resourceId = `cmt_${index}`
      resourceIds.push(resourceId)
      links[resourceId] = [link(`rlink_${index}`, `file_${index}`, 1788400000)]
    }
    const { base, stats } = fakeBase(links, { delayMs: 5 })
    const storage = createAttachmentStorage(fetch, {
      base,
      concurrency: 3,
    })
    const scanBudget = budget()

    const result = await storage.listLinksForResources({
      organizationId: 'org_1',
      actorUserId: null,
      resourceType: 'comment',
      resourceIds,
      budget: scanBudget,
    })

    expect(result.error).toBeNull()
    expect(result.data?.exhausted).toBeNull()
    expect([...(result.data?.byResource.keys() ?? [])]).toEqual(resourceIds)
    expect(result.data?.byResource.get('cmt_4')).toEqual([
      { link: links.cmt_4![0], file: file('file_4') },
    ])
    expect(stats().maxInFlight).toBeLessThanOrEqual(3)
    expect(stats().maxInFlight).toBeGreaterThan(1)
    expect(scanBudget.spentRequests).toBe(20)
    expect(base.listLinks).toHaveBeenCalledTimes(10)
    expect(base.retrieveFile).toHaveBeenCalledTimes(10)
  })

  it('orders each resource by creation time, then link id', async () => {
    const links = {
      iss_1: [
        link('rlink_b', 'file_b', 1788400000),
        link('rlink_a', 'file_a', 1788400000),
        link('rlink_old', 'file_old', 1788399999),
      ],
    }
    const { base } = fakeBase(links)
    const storage = createAttachmentStorage(fetch, { base })

    const result = await storage.listLinksForResources({
      organizationId: 'org_1',
      actorUserId: null,
      resourceType: 'issue',
      resourceIds: ['iss_1'],
      budget: budget(),
    })

    expect(result.error).toBeNull()
    expect(
      result.data?.byResource.get('iss_1')?.map((entry) => entry.link.id)
    ).toEqual(['rlink_old', 'rlink_a', 'rlink_b'])
  })

  it('marks failed file fetches unavailable without aborting the scan', async () => {
    const links = {
      iss_1: [link('rlink_1', 'file_1', 1788400000)],
      iss_2: [link('rlink_2', 'file_2', 1788400000)],
    }
    const { base } = fakeBase(links, { failFile: (id) => id === 'file_1' })
    const storage = createAttachmentStorage(fetch, { base })

    const result = await storage.listLinksForResources({
      organizationId: 'org_1',
      actorUserId: null,
      resourceType: 'issue',
      resourceIds: ['iss_1', 'iss_2'],
      budget: budget(),
    })

    expect(result.error).toBeNull()
    expect(result.data?.exhausted).toBeNull()
    expect(result.data?.byResource.get('iss_1')).toEqual([
      { link: links.iss_1![0], file: null },
    ])
    expect(result.data?.byResource.get('iss_2')).toEqual([
      { link: links.iss_2![0], file: file('file_2') },
    ])
  })

  it('fails the call when a link list fails', async () => {
    const { base } = fakeBase({}, { failList: () => true })
    const storage = createAttachmentStorage(fetch, { base })

    const result = await storage.listLinksForResources({
      organizationId: 'org_1',
      actorUserId: null,
      resourceType: 'issue',
      resourceIds: ['iss_1'],
      budget: budget(),
    })

    expect(result.data).toBeNull()
    expect(result.error).toEqual({
      code: 'projects/record-attachment-unavailable',
    })
  })

  it('stops at the request budget without exceeding it', async () => {
    const links: Record<string, StoredAttachmentLink[]> = {}
    const resourceIds: string[] = []
    for (let index = 0; index < 10; index += 1) {
      const resourceId = `cmt_${index}`
      resourceIds.push(resourceId)
      links[resourceId] = [link(`rlink_${index}`, `file_${index}`, 1788400000)]
    }
    const { base } = fakeBase(links)
    const storage = createAttachmentStorage(fetch, { base, concurrency: 4 })
    const scanBudget = budget({ maxRequests: 5 })

    const result = await storage.listLinksForResources({
      organizationId: 'org_1',
      actorUserId: null,
      resourceType: 'comment',
      resourceIds,
      budget: scanBudget,
    })

    expect(result.error).toBeNull()
    expect(result.data?.exhausted).toBe('scan-budget')
    expect(scanBudget.spentRequests).toBeLessThanOrEqual(5)
    expect(
      base.listLinks.mock.calls.length + base.retrieveFile.mock.calls.length
    ).toBeLessThanOrEqual(5)
    // Four lists fit, but the four file fetches do not, so the call
    // stops with listed-but-unfetched resources the service re-scans.
    expect([...(result.data?.byResource.keys() ?? [])]).toEqual([
      'cmt_0',
      'cmt_1',
      'cmt_2',
      'cmt_3',
    ])
  })

  it('shares one budget across calls in a request', async () => {
    const { base } = fakeBase({ iss_1: [link('rlink_1', 'file_1', 1)] })
    const storage = createAttachmentStorage(fetch, { base })
    const scanBudget = budget({ maxRequests: 2 })

    const first = await storage.listLinksForResources({
      organizationId: 'org_1',
      actorUserId: null,
      resourceType: 'issue',
      resourceIds: ['iss_1'],
      budget: scanBudget,
    })
    expect(first.error).toBeNull()
    expect(first.data?.exhausted).toBeNull()
    expect(scanBudget.spentRequests).toBe(2)

    const second = await storage.listLinksForResources({
      organizationId: 'org_1',
      actorUserId: null,
      resourceType: 'comment',
      resourceIds: ['cmt_9'],
      budget: scanBudget,
    })
    expect(second.error).toBeNull()
    expect(second.data?.exhausted).toBe('scan-budget')
    expect(second.data?.byResource.size).toBe(0)
  })

  it('refuses to start past the deadline without issuing requests', async () => {
    const { base } = fakeBase({ iss_1: [link('rlink_1', 'file_1', 1)] })
    const storage = createAttachmentStorage(fetch, { base })
    const scanBudget = budget({ deadlineAt: Date.now() - 1 })

    const result = await storage.listLinksForResources({
      organizationId: 'org_1',
      actorUserId: null,
      resourceType: 'issue',
      resourceIds: ['iss_1'],
      budget: scanBudget,
    })

    expect(result.error).toBeNull()
    expect(result.data?.exhausted).toBe('deadline')
    expect(result.data?.byResource.size).toBe(0)
    expect(base.listLinks).not.toHaveBeenCalled()
    expect(base.retrieveFile).not.toHaveBeenCalled()
  })

  it('aborts mid-scan when the clock passes the deadline', async () => {
    const links: Record<string, StoredAttachmentLink[]> = {}
    const resourceIds: string[] = []
    for (let index = 0; index < 8; index += 1) {
      const resourceId = `cmt_${index}`
      resourceIds.push(resourceId)
      links[resourceId] = []
    }
    let tick = 0
    const { base } = fakeBase(links)
    const storage = createAttachmentStorage(fetch, {
      base,
      concurrency: 2,
      now: () => {
        tick += 1
        return tick <= 2 ? 1000 : 2000
      },
    })

    const result = await storage.listLinksForResources({
      organizationId: 'org_1',
      actorUserId: null,
      resourceType: 'comment',
      resourceIds,
      budget: budget({ deadlineAt: 1500 }),
    })

    expect(result.error).toBeNull()
    expect(result.data?.exhausted).toBe('deadline')
    expect(base.listLinks.mock.calls.length).toBeLessThan(8)
  })

  it('returns an empty scan without requests', async () => {
    const { base } = fakeBase({})
    const storage = createAttachmentStorage(fetch, { base })
    const scanBudget = budget()

    const result = await storage.listLinksForResources({
      organizationId: 'org_1',
      actorUserId: null,
      resourceType: 'comment',
      resourceIds: [],
      budget: scanBudget,
    })

    expect(result.error).toBeNull()
    expect(result.data?.exhausted).toBeNull()
    expect(result.data?.byResource.size).toBe(0)
    expect(scanBudget.spentRequests).toBe(0)
    expect(base.listLinks).not.toHaveBeenCalled()
  })
})
