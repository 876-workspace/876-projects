import { readdir, readFile, unlink } from 'node:fs/promises'
import path from 'node:path'
import {
  docsDraftsDirectory,
  docsDraftsRecoveryFileSchema,
} from '@876/projects/contracts'

export type DocsDraftsWrite = (
  projectRef: string,
  input: {
    batchId: string
    executionId?: string
    units: Record<string, unknown>[]
  }
) => Promise<{ error: { code: string; message: string } | null }>

export type DocsDraftsRetryResult = {
  /** Files the docs service accepted; each was removed. */
  delivered: string[]
  /** Files still on disk, with why. */
  remaining: { file: string; reason: string }[]
}

/**
 * Retries the documentation drafts a worker saved under
 * `.876/docs-drafts/<runId>/` when docs.write could not reach the docs
 * service (D10). A file the service accepts is removed; an unreadable file
 * or a refused batch stays, with its reason, for a person to look at.
 */
export async function retryDocsDrafts(input: {
  root: string
  runId: string
  write: DocsDraftsWrite
}): Promise<DocsDraftsRetryResult> {
  const relative = docsDraftsDirectory(input.runId)
  const directory = path.join(input.root, relative)
  let names: string[]
  try {
    names = (await readdir(directory)).filter((name) => name.endsWith('.json'))
  } catch {
    return { delivered: [], remaining: [] }
  }
  const result: DocsDraftsRetryResult = { delivered: [], remaining: [] }
  for (const name of names.sort()) {
    const file = `${relative}/${name}`
    let parsed
    try {
      parsed = docsDraftsRecoveryFileSchema.safeParse(
        JSON.parse(await readFile(path.join(directory, name), 'utf8'))
      )
    } catch {
      result.remaining.push({ file, reason: 'not valid JSON' })
      continue
    }
    if (!parsed.success || parsed.data.runId !== input.runId) {
      result.remaining.push({ file, reason: 'not a docs draft of this Run' })
      continue
    }
    const saved = parsed.data
    const response = await input.write(saved.projectRef, {
      batchId: saved.batchId,
      ...(saved.executionId ? { executionId: saved.executionId } : {}),
      units: saved.units,
    })
    if (response.error) {
      result.remaining.push({
        file,
        reason: `${response.error.code}: ${response.error.message}`,
      })
      continue
    }
    await unlink(path.join(directory, name))
    result.delivered.push(file)
  }
  return result
}
