'use client'

import { useEffect, useEffectEvent, useState } from 'react'

import { isConnectionError } from './connection-error'
import {
  MAX_AUTOMATIC_RETRIES,
  clearRetries,
  retriesSpent,
  spendRetry,
} from './retry-budget'

/** A static file that needs no session, so a probe costs the server nothing. */
const PROBE_URL = '/sw.js'
const PROBE_TIMEOUT_MS = 5_000
const RETRY_DELAYS_MS = [0, 1_000, 3_000]
const OFFLINE_CHECK_MS = 3_000

async function canReachApp(): Promise<boolean> {
  if (!navigator.onLine) return false
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS)
  try {
    await fetch(PROBE_URL, {
      method: 'HEAD',
      cache: 'no-store',
      credentials: 'omit',
      signal: controller.signal,
    })
    return true
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

export type ConnectionRecovery = 'not-connection' | 'reconnecting' | 'gave-up'

/**
 * Loads the page again after its connection dropped, which iOS does to every
 * open request when the app goes to the background. It waits until the app is
 * visible and can reach the server, because a retry before that opens the
 * browser's own offline page. After three retries in a minute it stops, and
 * tries again only when the viewer returns or the connection does.
 */
export function useConnectionRecovery(
  error: unknown,
  retry: () => void
): ConnectionRecovery {
  const dropped = isConnectionError(error)
  const [gaveUp, setGaveUp] = useState(false)
  const runRetry = useEffectEvent(retry)
  const markGaveUp = useEffectEvent(setGaveUp)

  useEffect(() => {
    if (!dropped) return
    let active = true
    let checking = false
    let timer: ReturnType<typeof setTimeout> | undefined

    const schedule = (delay: number) => {
      clearTimeout(timer)
      timer = setTimeout(() => void attempt(), delay)
    }
    const attempt = async () => {
      if (!active || checking || document.hidden) return
      checking = true
      const reachable = await canReachApp()
      checking = false
      if (!active || document.hidden) return
      if (!reachable) {
        schedule(OFFLINE_CHECK_MS)
        return
      }
      if (!spendRetry()) {
        markGaveUp(true)
        return
      }
      runRetry()
    }
    const resume = () => {
      if (document.hidden) return
      clearRetries()
      markGaveUp(false)
      schedule(0)
    }

    const spent = retriesSpent()
    if (spent >= MAX_AUTOMATIC_RETRIES) markGaveUp(true)
    else {
      markGaveUp(false)
      schedule(RETRY_DELAYS_MS[spent] ?? 0)
    }
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('pageshow', resume)
    window.addEventListener('online', resume)
    return () => {
      active = false
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('pageshow', resume)
      window.removeEventListener('online', resume)
    }
  }, [dropped, error])

  if (!dropped) return 'not-connection'
  return gaveUp ? 'gave-up' : 'reconnecting'
}
