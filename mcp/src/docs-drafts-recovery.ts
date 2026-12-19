import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { isProjectsApiUnavailable } from '@876/projects'
import {
  docsDraftsDirectory,
  docsDraftsFileName,
  type DocsDraftsRecoveryFile,
} from '@876/projects/contracts'

/**
 * Saves a batch that docs.write could not deliver (D10) and returns the
 * directory, relative to `root`, for the worker to name in its report.
 */
export async function saveDocsDraftsForRecovery(input: {
  root: string
  runId: string
  projectRef: string
  batchId: string
  executionId: string | null
  error: string
  units: readonly Record<string, unknown>[]
  now?: Date
}): Promise<string> {
  const relative = docsDraftsDirectory(input.runId)
  const directory = path.join(input.root, relative)
  await mkdir(directory, { recursive: true })
  const file: DocsDraftsRecoveryFile = {
    version: 1,
    runId: input.runId,
    projectRef: input.projectRef,
    batchId: input.batchId,
    executionId: input.executionId,
    savedAt: (input.now ?? new Date()).toISOString(),
    error: input.error,
    units: [...input.units],
  }
  await writeFile(
    path.join(directory, docsDraftsFileName(input.batchId)),
    `${JSON.stringify(file, null, 2)}\n`,
    'utf8'
  )
  return relative
}

/** True when the docs service could not be reached, not when it refused. */
export function isDocsServiceOutage(error: { code: string }): boolean {
  return (
    isProjectsApiUnavailable(error) || error.code === 'projects/internal-error'
  )
}
