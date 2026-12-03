import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'

import { parseModelsOutput } from './preflight.js'

const execFileAsync = promisify(execFile)
const CACHE_TTL_MS = 24 * 60 * 60 * 1000

/** List models offered to one agy account, caching successful listings for a day. */
export async function readAgyOfferedModels(options: {
  stateDir: string
  accountRef: string
  env?: NodeJS.ProcessEnv
  now?: number
  list?: () => Promise<string>
}): Promise<string[] | null> {
  const key = createHash('sha256').update(options.accountRef).digest('hex')
  const cacheFile = join(options.stateDir, `agy-offered-models-${key}.json`)
  const now = options.now ?? Date.now()
  try {
    const cached: unknown = JSON.parse(await readFile(cacheFile, 'utf8'))
    if (
      cached &&
      typeof cached === 'object' &&
      'at' in cached &&
      'models' in cached &&
      typeof cached.at === 'number' &&
      cached.at <= now &&
      now - cached.at < CACHE_TTL_MS &&
      Array.isArray(cached.models) &&
      cached.models.every((model) => typeof model === 'string')
    ) {
      return cached.models
    }
  } catch {
    // Missing or invalid cache; ask the harness.
  }
  try {
    const output = options.list
      ? await options.list()
      : (
          await execFileAsync('agy', ['models'], {
            env: options.env ?? process.env,
            timeout: 5000,
          })
        ).stdout
    const models = parseModelsOutput(output)
    await mkdir(options.stateDir, { recursive: true })
    await writeFile(cacheFile, JSON.stringify({ at: now, models }), {
      mode: 0o600,
    })
    return models
  } catch {
    return null
  }
}
