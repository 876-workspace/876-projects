import type { LaunchProjectsClient } from '../projects.js'

function nowSeconds(): number {
  return Math.floor(Date.now() / 1000)
}

/** Renews a delegation token before it expires; the returned function stops renewal and waits for any renewal in flight. */
export function startDelegationRefresh(
  projects: Pick<LaunchProjectsClient, 'refreshDelegationToken'>,
  tokenId: string,
  /** Undefined for an independent launch, whose token no session created. */
  parentExecutionId: string | undefined,
  ttlSeconds: number,
  expiresAt: number,
  warnings: string[]
): () => Promise<void> {
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let inFlight: Promise<void> | undefined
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
          if (result.error !== null) {
            warnings.push(`failed to refresh delegation token: ${result.error}`)
            if (!stopped) schedule(30_000)
          } else if (!stopped)
            schedule(
              Math.max(
                1_000,
                (result.data.expiresAt -
                  nowSeconds() -
                  Math.min(300, Math.max(30, ttlSeconds / 5))) *
                  1000
              )
            )
        } catch (error) {
          warnings.push(
            `failed to refresh delegation token: ${error instanceof Error ? error.message : String(error)}`
          )
          if (!stopped) schedule(30_000)
        }
      })()
    }, delayMs)
    timer.unref?.()
  }
  schedule(
    Math.max(
      1_000,
      (expiresAt - nowSeconds() - Math.min(300, Math.max(30, ttlSeconds / 5))) *
        1000
    )
  )
  return async () => {
    stopped = true
    if (timer) clearTimeout(timer)
    await inFlight
  }
}
