import { appendFile, mkdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

export type PresenceBaselineEvent = 'presence.claim' | 'presence.renew'

/**
 * Non-content timing record for lease claim/renew calls. Carries lineage and
 * outcome only: never tokens, prompts, payloads, or transcripts. The series
 * measures adapter timing so Live thresholds are tuned from evidence.
 */
export type PresenceBaselineRecord = {
  version: 1
  at: number
  harnessSessionId: string
  executionId: string
  harnessKey: string | null
  event: PresenceBaselineEvent
  durationMs: number
  success: boolean
  detail?: string
}

export function presenceBaselinePath(
  env: Record<string, string | undefined>
): string {
  const override = env.PROJECTS_PRESENCE_BASELINE_PATH?.trim()
  if (override) return override
  return join(homedir(), '.876', 'runtime', 'presence-baseline.jsonl')
}

export type BaselineWriter = (path: string, line: string) => Promise<void>

async function defaultWrite(path: string, line: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 })
  await appendFile(path, line, { mode: 0o600 })
}

// Serializes timing appends so the spool keeps call order. Concurrent
// fire-and-forget appends can otherwise land out of order, which corrupts
// the claim/renew timing series the spool exists to measure.
let pending: Promise<void> = Promise.resolve()

/** Best-effort local timing spool; failures never affect presence or the child. */
export async function appendPresenceBaseline(
  env: Record<string, string | undefined>,
  record: PresenceBaselineRecord,
  write: BaselineWriter = defaultWrite
): Promise<void> {
  const task = pending.then(() =>
    write(presenceBaselinePath(env), `${JSON.stringify(record)}\n`)
  )
  pending = task.then(
    () => undefined,
    () => undefined
  )
  try {
    await task
  } catch {
    // Baseline capture must never fail presence or the wrapped command.
  }
}
