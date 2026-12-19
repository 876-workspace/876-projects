import { z } from 'zod'

/**
 * Local recovery of documentation drafts (D10). When docs.write cannot reach
 * the docs service, the worker saves each batch as one JSON file under
 * `.876/docs-drafts/<runId>/`; `eight76 run finalize` retries the files and
 * removes each one that the service accepts.
 */
export const DOCS_DRAFTS_DIRECTORY = '.876/docs-drafts'

export const docsDraftsRecoveryFileSchema = z.object({
  version: z.literal(1),
  runId: z.string().min(1),
  projectRef: z.string().min(1),
  batchId: z.string().min(1),
  executionId: z.string().min(1).nullable(),
  savedAt: z.string(),
  /** The error the docs service returned, as text. */
  error: z.string(),
  units: z.array(z.record(z.string(), z.unknown())).min(1).max(8),
})
export type DocsDraftsRecoveryFile = z.infer<
  typeof docsDraftsRecoveryFileSchema
>

/** `.876/docs-drafts/<runId>` relative to the repository root. */
export function docsDraftsDirectory(runId: string): string {
  return `${DOCS_DRAFTS_DIRECTORY}/${runId.replace(/[^A-Za-z0-9_-]/g, '_')}`
}

/** The file name of one saved batch. */
export function docsDraftsFileName(batchId: string): string {
  return `${batchId.replace(/[^A-Za-z0-9_-]/g, '_')}.json`
}
