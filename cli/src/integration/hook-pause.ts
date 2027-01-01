import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { daemonPaths } from '@876/projects/agent-daemon'

/** After a failed call, the hooks of that session skip the network this long (D07). */
export const HOOK_PAUSE_MS = 60_000
/** Statuses that mean the API is down or too slow, not that it refused. */
const OUTAGE_STATUSES = new Set([502, 503, 504])

/** A hook skipped the network: its update stays pending for a later hook. */
export class HookApiPausedError extends Error {
  constructor(until: number) {
    super(
      `876 Projects was unavailable; hooks skip it until ${new Date(until).toISOString()}.`
    )
    this.name = 'HookApiPausedError'
  }
}

const pauseFile = (
  homeDir: string,
  env: Record<string, string | undefined>,
  key: string
) =>
  join(
    daemonPaths(homeDir, env).dir,
    'hook-pause',
    `${createHash('sha256').update(key).digest('hex').slice(0, 32)}.json`
  )

async function pausedUntil(file: string): Promise<number> {
  try {
    const raw = JSON.parse(await readFile(file, 'utf8')) as { until?: unknown }
    return typeof raw.until === 'number' ? raw.until : 0
  } catch {
    return 0
  }
}

/**
 * Every hook is its own process, so a failure is kept in a file: for 60 s
 * after one hook could not reach the API, the later hooks of that session
 * answer at once instead of waiting on the network. A call that the server
 * answered, refusals included, clears the pause.
 */
export function pausingFetch(
  fetchImpl: typeof fetch,
  options: {
    homeDir: string
    env: Record<string, string | undefined>
    key: string
    now?: () => number
  }
): typeof fetch {
  const now = options.now ?? Date.now
  const file = pauseFile(options.homeDir, options.env, options.key)
  const pause = async () => {
    await mkdir(join(file, '..'), { recursive: true, mode: 0o700 })
    const tmp = `${file}.${process.pid}.tmp`
    await writeFile(tmp, JSON.stringify({ until: now() + HOOK_PAUSE_MS }), {
      mode: 0o600,
    })
    await rename(tmp, file)
  }
  return async (input, init) => {
    const until = await pausedUntil(file)
    if (now() < until) throw new HookApiPausedError(until)
    let response: Response
    try {
      response = await fetchImpl(input, init)
    } catch (error) {
      const caller =
        init?.signal ?? (input instanceof Request ? input.signal : undefined)
      // A deadline the hook set itself is a slow API too; only its own end is not.
      if (!caller?.aborted || caller.reason?.name === 'TimeoutError')
        await pause().catch(() => undefined)
      throw error
    }
    if (OUTAGE_STATUSES.has(response.status))
      await pause().catch(() => undefined)
    else if (until) await rm(file, { force: true }).catch(() => undefined)
    return response
  }
}
