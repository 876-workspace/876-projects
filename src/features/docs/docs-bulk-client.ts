'use client'

import { docsNavPageSchema, type DocsNavPage } from '@876/projects/contracts'
import { z } from 'zod'

import {
  DOCS_BULK_BATCH_SIZE,
  chunkPageIds,
  docsBulkPagesResultSchema,
  type DocsBulkAction,
  type DocsBulkBatchOutcome,
  type DocsBulkError,
  type DocsBulkPagesResult,
} from './docs-bulk-contracts.js'

export type DocsBulkClientResult<T> =
  | { data: T; error: null }
  | { data: null; error: DocsBulkError }

const errorObjectSchema = z.object({
  code: z.string().min(1),
  message: z.string().min(1),
})

function statusFallbackCode(status: number): string {
  if (status === 401) return 'projects/unauthorized'
  if (status === 403) return 'projects/forbidden'
  if (status === 404) return 'projects/not-found'
  if (status === 422) return 'projects/invalid-request'
  if (status === 503) return 'projects/unavailable'
  return 'client/invalid-response'
}

function isAbortError(error: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return true
  return (
    typeof DOMException !== 'undefined' &&
    error instanceof DOMException &&
    error.name === 'AbortError'
  )
}

async function parseJsonEnvelope<T>(
  response: Response,
  schema: z.ZodType<T>
): Promise<DocsBulkClientResult<T>> {
  const payload: unknown = await response.json().catch(() => null)
  if (typeof payload !== 'object' || payload === null) {
    return {
      data: null,
      error: {
        code: statusFallbackCode(response.status),
        message: 'The server returned an invalid response. Try again.',
      },
    }
  }

  const record = payload as Record<string, unknown>

  if (typeof record.error === 'string' && record.error.trim().length > 0) {
    return {
      data: null,
      error: {
        code: statusFallbackCode(response.status),
        message: record.error,
      },
    }
  }

  if (record.error !== null && record.error !== undefined) {
    const parsedError = errorObjectSchema.safeParse(record.error)
    if (parsedError.success) {
      return { data: null, error: parsedError.data }
    }
    return {
      data: null,
      error: {
        code: statusFallbackCode(response.status),
        message: 'The request could not be completed. Try again.',
      },
    }
  }

  if (!response.ok) {
    return {
      data: null,
      error: {
        code: statusFallbackCode(response.status),
        message: 'The request could not be completed. Try again.',
      },
    }
  }

  const parsedData = schema.safeParse(record.data)
  if (!parsedData.success) {
    return {
      data: null,
      error: {
        code: 'client/invalid-response',
        message: 'The server returned an invalid response. Try again.',
      },
    }
  }

  return { data: parsedData.data, error: null }
}

/**
 * Loads the project's Docs page list through the same-origin maintainer API route.
 * Passes `includeArchived=true` when `includeArchived` is enabled.
 */
export async function fetchMaintainerDocsPages(
  projectId: string,
  options: { includeArchived?: boolean; signal?: AbortSignal } = {}
): Promise<DocsBulkClientResult<DocsNavPage[]>> {
  const suffix = options.includeArchived ? '?includeArchived=true' : ''
  const url = `/api/projects/${encodeURIComponent(projectId)}/docs/pages${suffix}`
  try {
    const response = await fetch(url, {
      method: 'GET',
      signal: options.signal,
    })
    return parseJsonEnvelope(response, z.array(docsNavPageSchema))
  } catch (error) {
    if (isAbortError(error, options.signal))
      return {
        data: null,
        error: { code: 'network/aborted', message: 'Request was cancelled.' },
      }
    return {
      data: null,
      error: {
        code: 'network/offline',
        message: 'Could not reach the server. Check your connection and try again.',
      },
    }
  }
}

async function postBulkBatch(
  projectId: string,
  action: DocsBulkAction,
  pageIds: string[],
  confirm: boolean | undefined,
  signal?: AbortSignal
): Promise<DocsBulkClientResult<DocsBulkPagesResult>> {
  const url = `/api/projects/${encodeURIComponent(projectId)}/docs/pages/${action}`
  const body =
    action === 'delete'
      ? { pageIds, confirm: confirm === true }
      : { pageIds }
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    })
    return parseJsonEnvelope(response, docsBulkPagesResultSchema)
  } catch (error) {
    if (isAbortError(error, signal))
      return {
        data: null,
        error: { code: 'network/aborted', message: 'Request was cancelled.' },
      }
    return {
      data: null,
      error: {
        code: 'network/offline',
        message: 'Could not reach the server. Check your connection and try again.',
      },
    }
  }
}

/**
 * Executes a bulk archive, restore, or permanent delete across arbitrarily large
 * selections by splitting into sequential batches of at most 100 IDs.
 *
 * Refuses `delete` unless `confirm === true` is explicitly passed. If a later
 * batch fails, earlier completed results are preserved alongside the failed IDs.
 */
export async function executeBulkDocsAction(input: {
  projectId: string
  action: DocsBulkAction
  pageIds: readonly string[]
  confirm?: boolean
  batchSize?: number
  signal?: AbortSignal
  onProgress?: (progress: {
    completedBatches: number
    totalBatches: number
  }) => void
}): Promise<DocsBulkBatchOutcome> {
  const batches = chunkPageIds(
    input.pageIds,
    Math.min(input.batchSize ?? DOCS_BULK_BATCH_SIZE, DOCS_BULK_BATCH_SIZE)
  )
  const requestedIds = batches.flat()

  if (requestedIds.length === 0) {
    return {
      action: input.action,
      requestedIds: [],
      updated: [],
      missing: [],
      unchanged: [],
      failed: [],
      error: null,
    }
  }

  if (input.action === 'delete' && input.confirm !== true) {
    return {
      action: 'delete',
      requestedIds,
      updated: [],
      missing: [],
      unchanged: [],
      failed: requestedIds,
      error: {
        code: 'projects/invalid-request',
        message: 'Permanent page deletion requires confirmation.',
      },
    }
  }

  const updated: string[] = []
  const missing: string[] = []
  const unchanged: string[] = []

  for (let index = 0; index < batches.length; index += 1) {
    const batch = batches[index]!
    const result = await postBulkBatch(
      input.projectId,
      input.action,
      batch,
      input.confirm,
      input.signal
    )

    if (result.error) {
      const failed = batches.slice(index).flat()
      return {
        action: input.action,
        requestedIds,
        updated,
        missing,
        unchanged,
        failed,
        error: result.error,
      }
    }

    const updatedSet = new Set(result.data.updated)
    const missingSet = new Set(result.data.missing)
    updated.push(...result.data.updated)
    missing.push(...result.data.missing)
    for (const id of batch) {
      if (!updatedSet.has(id) && !missingSet.has(id)) unchanged.push(id)
    }

    input.onProgress?.({
      completedBatches: index + 1,
      totalBatches: batches.length,
    })
  }

  return {
    action: input.action,
    requestedIds,
    updated,
    missing,
    unchanged,
    failed: [],
    error: null,
  }
}
