import {
  RECORD_ATTACHMENT_MAX_CONTENT_BYTES,
  RECORD_ATTACHMENT_RELATION,
  RECORD_ATTACHMENT_SOURCE_APP_ID,
} from '@876/projects/contracts'
import { create876StorageServiceClient } from '@876/storage/service'
import type { FileCallerAssertion } from '@876/storage'

import { serviceCredential } from '../../platform/service-credential.js'
import {
  StreamLimitExceededError,
  readBoundedStream,
} from '../../platform/read-bounded-stream.js'

export type StoredAttachmentLink = {
  id: string
  fileId: string
  createdBy: string
  createdAt: number
}

export type StoredAttachmentFile = {
  id: string
  name: string
  contentType: string
  sizeBytes: number
  status: 'pending' | 'uploaded' | 'ready' | 'failed' | 'deleted'
}

export type AttachmentStorageError = {
  code:
    | 'projects/record-attachment-unavailable'
    | 'projects/record-attachment-too-large'
}

export type ListLinksResult =
  | { data: StoredAttachmentLink[]; error: null }
  | { data: null; error: AttachmentStorageError }

export type RetrieveFileResult =
  | { data: StoredAttachmentFile; error: null }
  | { data: null; error: AttachmentStorageError }

/**
 * One discovered link with its file metadata. `file: null` means the
 * file fetch failed (the attachment is unavailable), never "not yet
 * fetched": every link in an adapter result completed its file lookup.
 */
export type LinkWithFile = {
  link: StoredAttachmentLink
  file: StoredAttachmentFile | null
}

/**
 * Per-call Storage budget shared across every adapter call in one API
 * request. `spentRequests` is mutated by the adapter as HTTP requests
 * are issued; callers create one budget per API call.
 */
export type AttachmentScanBudget = {
  maxRequests: number
  deadlineAt: number
  spentRequests: number
}

export type AttachmentScanExhaustion = 'scan-budget' | 'deadline'

export type LinksForResources = {
  /**
   * Fully processed link prefixes in deterministic (createdAt, id)
   * order, keyed by resource in request order. A resource missing from
   * the map was never scanned; a short array means the scan stopped
   * mid-resource and the caller must resume after the final link.
   */
  byResource: Map<string, LinkWithFile[]>
  exhausted: AttachmentScanExhaustion | null
}

export type LinksForResourcesResult =
  | { data: LinksForResources; error: null }
  | { data: null; error: AttachmentStorageError }

/**
 * Maximum concurrent Storage requests issued by one adapter call. The
 * scan walks resources in order in batches of this size so a large
 * issue cannot fan out into thousands of simultaneous requests.
 */
export const RECORD_ATTACHMENT_STORAGE_CONCURRENCY = 6

export type AttachmentStorage = {
  listLinks(input: {
    organizationId: string
    actorUserId: string | null
    resourceType: string
    resourceId: string
  }): Promise<ListLinksResult>
  retrieveFile(input: {
    organizationId: string
    actorUserId: string | null
    fileId: string
  }): Promise<RetrieveFileResult>
  listLinksForResources(input: {
    organizationId: string
    actorUserId: string | null
    resourceType: string
    resourceIds: string[]
    budget: AttachmentScanBudget
  }): Promise<LinksForResourcesResult>
  readBytes(input: {
    organizationId: string
    actorUserId: string | null
    fileId: string
  }): Promise<
    | { data: Buffer; error: null }
    | { data: null; error: AttachmentStorageError }
  >
}

export type AttachmentStorageOptions = {
  concurrency?: number
  now?: () => number
  /**
   * Test seam for the single-resource Storage calls behind the batch
   * adapter. Production uses the live Storage client; tests inject a
   * counting fake to prove concurrency, budget, and deadline bounds.
   */
  base?: Pick<AttachmentStorage, 'listLinks' | 'retrieveFile'>
}

function storage() {
  return create876StorageServiceClient({
    baseUrl: process.env.STORAGE_API_URL,
    credential: serviceCredential(),
  })
}

function caller(
  organizationId: string,
  actorUserId: string | null
): FileCallerAssertion {
  // Organization identity alone arbitrates organization-audience reads.
  // No end-user principal is fabricated when the operator acts without
  // one: app-audience data fails closed in Storage instead.
  return {
    sourceAppId: RECORD_ATTACHMENT_SOURCE_APP_ID,
    actorOrgId: organizationId,
    ...(actorUserId !== null ? { actorUserId } : {}),
  }
}

export function compareAttachmentLinks(
  a: StoredAttachmentLink,
  b: StoredAttachmentLink
): number {
  if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt
  if (a.id === b.id) return 0
  return a.id < b.id ? -1 : 1
}

async function realListLinks(input: {
  organizationId: string
  actorUserId: string | null
  resourceType: string
  resourceId: string
}): Promise<ListLinksResult> {
  const listed = await storage().resourceLinks.list(
    {
      app_id: RECORD_ATTACHMENT_SOURCE_APP_ID,
      resource_type: input.resourceType,
      resource_id: input.resourceId,
      relation: RECORD_ATTACHMENT_RELATION,
    },
    caller(input.organizationId, input.actorUserId)
  )
  if (listed.error !== null || !listed.data)
    return {
      data: null,
      error: { code: 'projects/record-attachment-unavailable' },
    }
  return {
    data: listed.data.data.map((link) => ({
      id: link.id,
      fileId: link.file_id,
      createdBy: link.created_by,
      createdAt: link.created_at,
    })),
    error: null,
  }
}

async function realRetrieveFile(input: {
  organizationId: string
  actorUserId: string | null
  fileId: string
}): Promise<RetrieveFileResult> {
  const file = await storage().files.retrieve(
    input.fileId,
    caller(input.organizationId, input.actorUserId)
  )
  if (file.error !== null || !file.data)
    return {
      data: null,
      error: { code: 'projects/record-attachment-unavailable' },
    }
  return {
    data: {
      id: file.data.id,
      name: file.data.original_name,
      contentType: file.data.content_type,
      sizeBytes: file.data.size_bytes,
      status: file.data.status,
    },
    error: null,
  }
}

export function createAttachmentStorage(
  fetchImpl: typeof fetch = fetch,
  options: AttachmentStorageOptions = {}
): AttachmentStorage {
  const base: Pick<AttachmentStorage, 'listLinks' | 'retrieveFile'> =
    options.base ?? {
      listLinks: realListLinks,
      retrieveFile: realRetrieveFile,
    }
  const concurrency = Math.max(
    Math.floor(options.concurrency ?? RECORD_ATTACHMENT_STORAGE_CONCURRENCY),
    1
  )
  const now = options.now ?? Date.now
  const common = (input: {
    organizationId: string
    actorUserId: string | null
  }) => ({
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
  })

  return {
    listLinks: base.listLinks,
    retrieveFile: base.retrieveFile,
    async listLinksForResources(input): Promise<LinksForResourcesResult> {
      const byResource = new Map<string, LinkWithFile[]>()
      const exhausted = (
        reason: AttachmentScanExhaustion
      ): LinksForResourcesResult => ({
        data: { byResource, exhausted: reason },
        error: null,
      })
      // Each resource batch completes fully (its lists, then its file
      // metadata) before the next batch starts, so exhaustion always
      // leaves a clean ordered prefix the service can resume after.
      for (
        let offset = 0;
        offset < input.resourceIds.length;
        offset += concurrency
      ) {
        if (now() >= input.budget.deadlineAt) return exhausted('deadline')
        const batch = input.resourceIds.slice(offset, offset + concurrency)
        if (
          input.budget.spentRequests + batch.length >
          input.budget.maxRequests
        )
          return exhausted('scan-budget')
        const listed = await Promise.all(
          batch.map((resourceId) =>
            base.listLinks({
              ...common(input),
              resourceType: input.resourceType,
              resourceId,
            })
          )
        )
        input.budget.spentRequests += batch.length
        const batchLinks: Array<{
          resourceId: string
          links: StoredAttachmentLink[]
        }> = []
        for (let index = 0; index < batch.length; index += 1) {
          const resourceId = batch[index]
          const found = listed[index]
          if (
            resourceId === undefined ||
            found === undefined ||
            found.error !== null
          )
            return {
              data: null,
              error: found?.error ?? {
                code: 'projects/record-attachment-unavailable',
              },
            }
          const links = [...found.data].sort(compareAttachmentLinks)
          batchLinks.push({ resourceId, links })
          byResource.set(resourceId, [])
        }
        const jobs = batchLinks.flatMap((entry) =>
          entry.links.map((link) => ({
            resourceId: entry.resourceId,
            link,
          }))
        )
        for (
          let jobOffset = 0;
          jobOffset < jobs.length;
          jobOffset += concurrency
        ) {
          if (now() >= input.budget.deadlineAt) return exhausted('deadline')
          const jobBatch = jobs.slice(jobOffset, jobOffset + concurrency)
          if (
            input.budget.spentRequests + jobBatch.length >
            input.budget.maxRequests
          )
            return exhausted('scan-budget')
          const files = await Promise.all(
            jobBatch.map((job) =>
              base.retrieveFile({
                ...common(input),
                fileId: job.link.fileId,
              })
            )
          )
          input.budget.spentRequests += jobBatch.length
          for (let index = 0; index < jobBatch.length; index += 1) {
            const job = jobBatch[index]
            const found = files[index]
            const target =
              job === undefined ? undefined : byResource.get(job.resourceId)
            if (job === undefined || target === undefined) continue
            target.push({
              link: job.link,
              file:
                found !== undefined && found.error === null ? found.data : null,
            })
          }
        }
      }
      return { data: { byResource, exhausted: null }, error: null }
    },
    async readBytes(input) {
      const read = await storage().files.createReadUrl(
        input.fileId,
        caller(input.organizationId, input.actorUserId),
        { expires_in: 60 }
      )
      if (read.error !== null || !read.data)
        return {
          data: null,
          error: { code: 'projects/record-attachment-unavailable' },
        }
      const response = await fetchImpl(read.data.url, {
        signal: AbortSignal.timeout(10000),
      })
      if (!response.ok)
        return {
          data: null,
          error: { code: 'projects/record-attachment-unavailable' },
        }
      try {
        const bytes = await readBoundedStream(
          response.body,
          RECORD_ATTACHMENT_MAX_CONTENT_BYTES
        )
        return { data: bytes, error: null }
      } catch (error) {
        if (error instanceof StreamLimitExceededError)
          return {
            data: null,
            error: { code: 'projects/record-attachment-too-large' },
          }
        return {
          data: null,
          error: { code: 'projects/record-attachment-unavailable' },
        }
      }
    },
  }
}
