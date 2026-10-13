'use client'

import Link from 'next/link'
import { useEffect, useState, useSyncExternalStore } from 'react'
import type {
  LiveFreshness,
  LiveRefreshDiagnostics,
} from '@/types/live-delivery-client'
import { formatRelativeTime } from '../relative-time'

export const MAX_STALE_RETAIN_SECONDS = 10 * 60

export function LiveRefreshStatus({
  freshness,
  lastSuccessAt,
  now,
  authRequired = false,
  retry,
  collapsed = false,
}: {
  freshness: LiveFreshness
  lastSuccessAt: number | null
  now: number
  authRequired?: boolean
  retry?: () => void
  collapsed?: boolean
}) {
  const [delay, setDelay] = useState({ freshness, visible: false })
  if (delay.freshness !== freshness) setDelay({ freshness, visible: false })
  useEffect(() => {
    if (authRequired) reloadLiveSession()
  }, [authRequired])
  useEffect(() => {
    if (freshness !== 'refreshing' && freshness !== 'stale') return
    const timer = setTimeout(() => setDelay({ freshness, visible: true }), 700)
    return () => clearTimeout(timer)
  }, [freshness])
  if (freshness === 'fresh' && !collapsed) return null
  if (
    !collapsed &&
    (freshness === 'refreshing' || freshness === 'stale') &&
    !delay.visible
  )
    return null
  const message = authRequired
    ? 'Sign in again'
    : collapsed || freshness === 'error'
      ? 'Live status couldn’t be refreshed'
      : freshness === 'offline'
        ? 'Offline'
        : freshness === 'refreshing'
          ? 'Refreshing Live status…'
          : 'Reconnecting…'
  return (
    <p
      role="status"
      className="text-fg-muted mb-3 flex flex-wrap items-center gap-x-2 text-xs"
    >
      <span>
        {message}
        {lastSuccessAt !== null &&
        (freshness === 'offline' || freshness === 'error' || collapsed)
          ? ` · last confirmed ${formatRelativeTime(lastSuccessAt, now)}`
          : ''}
      </span>
      {authRequired ? (
        <Link href="/login" className="text-fg min-h-11 underline">
          Sign in again
        </Link>
      ) : retry &&
        (freshness === 'error' || freshness === 'offline' || collapsed) ? (
        <button
          type="button"
          className="text-fg min-h-11 underline"
          onClick={retry}
        >
          Retry
        </button>
      ) : null}
    </p>
  )
}

export function reloadLiveSession(
  storage = sessionStorage,
  reload = () => window.location.reload()
) {
  const key = 'projects.live-auth-reload'
  try {
    const previous = Number(storage.getItem(key))
    if (previous > 0 && Date.now() - previous < 5 * 60_000) return
    storage.setItem(key, String(Date.now()))
    reload()
  } catch {
    // Disabled storage cannot safely guard automatic reload loops.
  }
}

export function LiveDebug({
  diagnostics,
  now,
}: {
  diagnostics: LiveRefreshDiagnostics
  now: number
}) {
  const enabled = useSyncExternalStore(
    subscribeDebug,
    debugEnabled,
    debugDisabled
  )
  const [clientNow, setClientNow] = useState(() => Date.now())
  useEffect(() => {
    if (!enabled) return
    const timer = setInterval(() => setClientNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [enabled])
  if (!enabled) return null
  return (
    <pre
      className="text-fg-muted my-2 overflow-x-auto text-[11px]"
      aria-label="Live refresh diagnostics"
    >
      {JSON.stringify(
        {
          ...diagnostics,
          inFlightAgeMs:
            diagnostics.inFlightSince === null
              ? null
              : Math.max(0, clientNow - diagnostics.inFlightSince),
          serverNow: now,
        },
        null,
        2
      )}
    </pre>
  )
}
const subscribeDebug = () => () => {}
const debugEnabled = () =>
  new URLSearchParams(window.location.search).get('liveDebug') === '1'
const debugDisabled = () => false
