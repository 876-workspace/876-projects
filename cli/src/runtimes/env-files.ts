import { mkdir, readdir, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'

/** Fallback age for a leftover environment file when no credential lifetime is known. */
export const DEFAULT_ENV_FILE_MAX_AGE_MS = 6 * 60 * 60_000

/** Name start of the files that carry worker prompts to their process. */
export const PROMPT_FILE_PREFIX = 'prompt-'

/** A queued launch can wait for days, and its prompt has to wait with it. */
const PROMPT_FILE_MAX_AGE_MS = 7 * 24 * 60 * 60_000

/** Directory for the short-lived files that carry worker credentials. */
export function envFileDir(homeDir: string) {
  return join(homeDir, '.876', 'run', 'env')
}

/** Creates the private directory (mode 0700) and returns its path. */
export async function ensureEnvFileDir(homeDir: string) {
  const dir = envFileDir(homeDir)
  await mkdir(dir, { recursive: true, mode: 0o700 })
  return dir
}

/**
 * Deletes files in `dir` that are older than `maxAgeMs`. Abandoned launches
 * leave these behind; nothing else reads them after their credential expires.
 * Errors on individual files, or a missing directory, are ignored.
 */
export async function sweepEnvFiles(
  dir: string,
  now: number = Date.now(),
  maxAgeMs: number = DEFAULT_ENV_FILE_MAX_AGE_MS
) {
  let names: string[]
  try {
    names = await readdir(dir)
  } catch {
    return
  }
  await Promise.all(
    names.map(async (name) => {
      try {
        const path = join(dir, name)
        const info = await stat(path)
        const limit = name.startsWith(PROMPT_FILE_PREFIX)
          ? Math.max(maxAgeMs, PROMPT_FILE_MAX_AGE_MS)
          : maxAgeMs
        if (info.isFile() && now - info.mtimeMs > limit)
          await rm(path, { force: true })
      } catch {
        /* Another process may have removed it; leave the rest. */
      }
    })
  )
}
