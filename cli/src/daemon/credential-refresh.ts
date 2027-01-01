import type { LaunchProjectsClient } from '../projects.js'

function nowSeconds(): number {
  return Math.floor(Date.now() / 1000)
}

/** Refusals that no later attempt can change. */
const PERMANENT_REFUSALS = new Set([
  'projects/delegation-token-invalid',
  'projects/delegation-token-not-found',
])

const RETRY_MS = 30_000

export type DelegationRefreshEvents = {
  onRenewed?: (expiresAt: number) => void
  /**
   * Called once, when no further renewal can be counted on: Projects refused
   * it for good, or it kept failing until the token was about to run out.
   */
  onEnding?: (expiresAt: number) => void
}

/** Renews a delegation token before it expires; the returned function stops renewal and waits for any renewal in flight. */
export function startDelegationRefresh(
  projects: Pick<LaunchProjectsClient, 'refreshDelegationToken'>,
  tokenId: string,
  /** Undefined for an independent launch, whose token no session created. */
  parentExecutionId: string | undefined,
  ttlSeconds: number,
  expiresAt: number,
  warnings: Pick<string[], 'push'>,
  events: DelegationRefreshEvents = {}
): () => Promise<void> {
  let stopped = false
  let ending = false
  let expires = expiresAt
  let timer: ReturnType<typeof setTimeout> | undefined
  let inFlight: Promise<void> | undefined
  const margin = Math.min(300, Math.max(30, ttlSeconds / 5))
  const untilRenewal = () =>
    Math.max(1_000, (expires - nowSeconds() - margin) * 1000)
  const failed = (message: string, code?: string) => {
    warnings.push(`failed to refresh delegation token: ${message}`)
    const left = expires - nowSeconds()
    // An expired token cannot be renewed, whatever the refusal says.
    const final = PERMANENT_REFUSALS.has(code ?? '') || left <= 0
    if (!ending && (final || left <= margin)) {
      ending = true
      events.onEnding?.(expires)
    }
    if (!final && !stopped)
      schedule(Math.max(1_000, Math.min(RETRY_MS, left * 500)))
  }
  const schedule = (delayMs: number) => {
    timer = setTimeout(() => {
      if (stopped) return
      inFlight = (async () => {
        try {
          const result = await projects.refreshDelegationToken(
            tokenId,
            parentExecutionId,
            ttlSeconds
          )
          if (stopped) return
          if (result.error !== null) failed(result.error, result.code)
          else {
            ending = false
            expires = result.data.expiresAt
            events.onRenewed?.(expires)
            schedule(untilRenewal())
          }
        } catch (error) {
          if (!stopped)
            failed(error instanceof Error ? error.message : String(error))
        }
      })()
    }, delayMs)
    timer.unref?.()
  }
  schedule(untilRenewal())
  return async () => {
    stopped = true
    if (timer) clearTimeout(timer)
    await inFlight
  }
}
