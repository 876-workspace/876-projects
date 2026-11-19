import type { DocsNavPage } from '@876/projects/contracts'
import { z } from 'zod'

/** Maximum number of page IDs accepted by the Phase 3a bulk endpoints per call. */
export const DOCS_BULK_BATCH_SIZE = 100

export type DocsBulkAction = 'archive' | 'restore' | 'delete'

export const docsBulkPageIdsSchema = z
  .array(z.string().trim().min(1))
  .min(1)
  .max(DOCS_BULK_BATCH_SIZE)

export const docsBulkPagesBodySchema = z.strictObject({
  pageIds: docsBulkPageIdsSchema,
})

export const docsDeletePagesBodySchema = docsBulkPagesBodySchema.extend({
  confirm: z.literal(true, {
    error: 'Permanent page deletion requires confirm: true.',
  }),
})

export const docsBulkPagesResultSchema = z.strictObject({
  updated: z.array(z.string()),
  missing: z.array(z.string()),
})

export type DocsBulkPagesResult = z.infer<typeof docsBulkPagesResultSchema>

export type DocsBulkError = {
  code: string
  message: string
}

export type DocsBulkBatchOutcome = {
  action: DocsBulkAction
  requestedIds: string[]
  updated: string[]
  missing: string[]
  /** Requested IDs omitted from both `updated` and `missing` (already in target state). */
  unchanged: string[]
  /** Requested IDs that did not complete because a batch failed. */
  failed: string[]
  error: DocsBulkError | null
}

/**
 * Deduplicates page IDs (preserving order, dropping blank strings) and splits
 * them into slices of at most `batchSize` (default 100) for Phase 3a bulk endpoints.
 */
export function chunkPageIds(
  pageIds: readonly string[],
  batchSize = DOCS_BULK_BATCH_SIZE
): string[][] {
  const limit = Math.max(1, Math.floor(batchSize))
  const unique: string[] = []
  const seen = new Set<string>()
  for (const raw of pageIds) {
    const id = raw.trim()
    if (!id || seen.has(id)) continue
    seen.add(id)
    unique.push(id)
  }
  const batches: string[][] = []
  for (let index = 0; index < unique.length; index += limit) {
    batches.push(unique.slice(index, index + limit))
  }
  return batches
}

/** True when a Docs page is archived via `archivedAt` (Phase 3a) or legacy `lifecycle`. */
export function isDocsPageArchived(
  page: Pick<DocsNavPage, 'archivedAt' | 'lifecycle'>
): boolean {
  return Boolean(page.archivedAt) || page.lifecycle === 'archived'
}
