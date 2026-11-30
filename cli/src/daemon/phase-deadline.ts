/** Longest one preflight step of `eight76 delegate` may take. */
export const DELEGATE_PHASE_TIMEOUT_MS = 15_000
/** A step slower than this tells the caller what it is waiting on. */
export const DELEGATE_PHASE_NOTICE_MS = 2_000

export class PhaseTimeoutError extends Error {
  constructor(
    readonly phase: string,
    readonly timeoutMs: number
  ) {
    super(
      `timed out after ${Math.round(timeoutMs / 1000)}s while ${phase}. Nothing was started. Check eight76 daemon status and the Projects API, then retry.`
    )
    this.name = 'PhaseTimeoutError'
  }
}

/**
 * Runs one step under a deadline and a named error, so a command never waits
 * silently. A step that outlives the notice time says what it waits on, on
 * stderr, which keeps stdout clean for `--json`.
 */
export async function withPhaseDeadline<T>(
  phase: string,
  work: () => Promise<T>,
  options: {
    timeoutMs?: number
    noticeMs?: number
    notify?: (message: string) => void
  } = {}
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? DELEGATE_PHASE_TIMEOUT_MS
  const noticeMs = options.noticeMs ?? DELEGATE_PHASE_NOTICE_MS
  const notify =
    options.notify ??
    ((message: string) => void process.stderr.write(`${message}\n`))
  const timers: NodeJS.Timeout[] = []
  try {
    return await Promise.race([
      work(),
      new Promise<never>((_, reject) => {
        timers.push(
          setTimeout(() => notify(`eight76 delegate: ${phase}…`), noticeMs)
        )
        timers.push(
          setTimeout(
            () => reject(new PhaseTimeoutError(phase, timeoutMs)),
            timeoutMs
          )
        )
      }),
    ])
  } finally {
    for (const timer of timers) clearTimeout(timer)
  }
}
