/** Projects HTTP deadlines, shared by SDK and native adapters. */
export const DEFAULT_PROJECTS_API_TIMEOUT_MS = 15_000
export const PROJECTS_API_TOTAL_TIMEOUT_MS = 45_000
/** A launch queues behind others on the same Run, for up to the server's 40 s. */
export const PROJECTS_API_DELEGATION_TIMEOUT_MS = 60_000
/** Run finalize imports the plan folder and records commits and docs checks. */
export const PROJECTS_API_RUN_FINALIZE_TIMEOUT_MS = 300_000

let warned = false

export function projectsApiTimeoutMs(): number {
  const value =
    typeof process === 'undefined'
      ? undefined
      : process.env.PROJECTS_API_TIMEOUT_MS
  if (value === undefined) return DEFAULT_PROJECTS_API_TIMEOUT_MS
  const ms = Number(value)
  if (Number.isSafeInteger(ms) && ms > 0 && ms <= 2_147_483_647) return ms
  if (!warned) {
    warned = true
    console.warn('Invalid PROJECTS_API_TIMEOUT_MS; using 15000 ms.')
  }
  return DEFAULT_PROJECTS_API_TIMEOUT_MS
}

/**
 * The deadline of a long operation or of a whole retried request.
 * `PROJECTS_API_TIMEOUT_MS` can raise it, never shorten it.
 */
export function projectsApiLongTimeoutMs(operationMs: number): number {
  return Math.max(operationMs, projectsApiTimeoutMs())
}

export class ProjectsApiTimeoutError extends Error {
  readonly code = 'network/timeout'

  constructor(ms: number, method: string, path: string) {
    super(
      `Projects API did not answer within ${ms / 1000} s (${method} ${path.split('?')[0]})`
    )
    this.name = 'ProjectsApiTimeoutError'
  }
}

/** A referenced timer and abort race cover even injected transports that ignore signals. */
export async function withProjectsDeadline<T>(
  method: string,
  path: string,
  caller: AbortSignal | undefined,
  work: (signal: AbortSignal) => Promise<T>,
  ms = projectsApiTimeoutMs()
): Promise<T> {
  const startedAt = Date.now()
  const controller = new AbortController()
  const signal = caller
    ? AbortSignal.any([caller, controller.signal])
    : controller.signal
  const timeout = new ProjectsApiTimeoutError(ms, method, path)
  const timer = setTimeout(() => controller.abort(timeout), ms)
  let rejectAbort: (() => void) | undefined
  try {
    signal.throwIfAborted()
    const aborted = new Promise<never>((_, reject) => {
      rejectAbort = () => reject(signal.reason)
      signal.addEventListener('abort', rejectAbort, { once: true })
    })
    return await Promise.race([aborted, work(signal)])
  } catch (error) {
    if (
      caller?.aborted &&
      error instanceof DOMException &&
      error.name === 'TimeoutError'
    )
      throw new ProjectsApiTimeoutError(
        Math.max(1, Date.now() - startedAt),
        method,
        path
      )
    throw error
  } finally {
    clearTimeout(timer)
    if (rejectAbort) signal.removeEventListener('abort', rejectAbort)
  }
}

/** For direct fetches whose response body is consumed by the caller. */
export function projectsFetch(fetchImpl: typeof fetch): typeof fetch {
  return (input, init) => {
    const ms = projectsApiTimeoutMs()
    const deadline = AbortSignal.timeout(ms)
    const caller =
      init?.signal ?? (input instanceof Request ? input.signal : undefined)
    const signal = caller ? AbortSignal.any([caller, deadline]) : deadline
    const method =
      init?.method ?? (input instanceof Request ? input.method : 'GET')
    const url = input instanceof Request ? input.url : String(input)
    const path = new URL(url, 'http://localhost').pathname
    const timeout = new ProjectsApiTimeoutError(ms, method, path)
    return withProjectsDeadline(
      method,
      path,
      signal,
      (bounded) => fetchImpl(input, { ...init, signal: bounded }),
      ms
    ).catch((error: unknown) => {
      if (deadline.aborted && !caller?.aborted) throw timeout
      throw error
    })
  }
}
