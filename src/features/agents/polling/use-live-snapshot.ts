'use client'

import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import { addBreadcrumb, captureMessage, metrics } from '@sentry/nextjs'
import type {
  LiveRefreshDiagnostics,
  LiveSnapshotRequest,
  LiveSnapshotResult,
} from '@/types/agent-session-polling'
import { LiveRefreshController } from './live-refresh-controller.js'
import { useNow } from './use-now.js'

/** A visible but untouched tab (a second monitor) stops polling after this. */
export const LIVE_IDLE_AFTER_MS = 5 * 60_000
const ACTIVITY_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel']

export function useLiveSnapshot<T>(
  initialData: T,
  generatedAt: number | null,
  initialStatus: 'ok' | 'error',
  enabled: boolean,
  fetchSnapshot: (
    request: LiveSnapshotRequest
  ) => Promise<LiveSnapshotResult<T>>,
  intervalMs: (data: T) => number,
  options?: { retryDelaysMs?: readonly number[] }
) {
  const retryDelaysMs = options?.retryDelaysMs
  const [initialClock] = useState(generatedAt)
  const [now, setNow] = useNow(initialClock, enabled)
  const [data, setData] = useState(initialData)
  const [diagnostics, setDiagnostics] = useState<LiveRefreshDiagnostics>({
    requestId: 0,
    reason: null,
    inFlightSince: null,
    lastAttemptAt: null,
    lastSuccessAt: initialStatus === 'ok' ? generatedAt : null,
    freshness:
      initialStatus === 'ok' && generatedAt !== null ? 'fresh' : 'error',
    authRequired: false,
    failure: initialStatus === 'error' ? 'server' : null,
    status: null,
    failures: 0,
  })
  const currentData = useRef(data)
  const controller = useRef<LiveRefreshController<T> | null>(null)
  const seed = useRef(initialData)
  const readSeedStatus = useEffectEvent(() => ({
    freshness: diagnostics.freshness,
    generatedAt: diagnostics.lastSuccessAt,
  }))

  useEffect(() => {
    if (!enabled) return
    const initial = readSeedStatus()
    let lastInputAt = Date.now()
    let idle = false
    const c = new LiveRefreshController<T>({
      initialFreshness: initial.freshness,
      initialServerNow: initial.generatedAt,
      fetchSnapshot,
      intervalMs: () => intervalMs(currentData.current),
      retryDelaysMs,
      visible: () => !document.hidden && !idle,
      online: () => navigator.onLine,
      apply: ({ data: next, serverNow, ...state }) => {
        if (next !== undefined) {
          currentData.current = next
          setData(next)
        }
        if (serverNow !== undefined) setNow(serverNow)
        setDiagnostics(state)
      },
      observe: (event) => {
        const fields = {
          ...event,
          visibilityState: document.visibilityState,
          online: navigator.onLine,
        }
        addBreadcrumb({
          category: 'live-refresh',
          level:
            event.event === 'failure' || event.event === 'timeout'
              ? 'warning'
              : 'info',
          data: fields,
        })
        if (event.event === 'success' && event.durationMs !== undefined)
          metrics.distribution(
            'projects.live.resume.duration',
            event.durationMs,
            {
              unit: 'millisecond',
              attributes: { reason: event.reason ?? 'unknown' },
            }
          )
        if (['failure', 'timeout', 'watchdog', 'gap'].includes(event.event))
          metrics.count('projects.live.refresh.recovery', 1, {
            attributes: {
              event: event.event,
              reason: event.reason ?? 'unknown',
            },
          })
        if (event.event === 'timeout' || event.event === 'watchdog')
          captureMessage('Live refresh recovery', {
            level: 'warning',
            extra: fields,
          })
      },
    })
    controller.current = c
    const visibility = () =>
      document.hidden ? c.onHidden() : c.request('visibility')
    const focus = () => c.request('focus')
    const online = () => c.request('online')
    const pageshow = () => c.request('pageshow')
    const hidden = () => c.onHidden()
    const resume = () => c.request('visibility')
    document.addEventListener('visibilitychange', visibility)
    document.addEventListener('freeze', hidden)
    document.addEventListener('resume', resume)
    window.addEventListener('focus', focus)
    window.addEventListener('online', online)
    window.addEventListener('pageshow', pageshow)
    window.addEventListener('pagehide', hidden)
    const activity = () => {
      lastInputAt = Date.now()
      if (!idle) return
      idle = false
      c.request('visibility')
    }
    for (const event of ACTIVITY_EVENTS)
      window.addEventListener(event, activity, { passive: true })
    const ticker = setInterval(() => {
      if (!idle && Date.now() - lastInputAt >= LIVE_IDLE_AFTER_MS) {
        idle = true
        c.onHidden()
      }
      c.tick()
    }, 1000)
    if (document.hidden) c.onHidden()
    else c.request('mount')
    return () => {
      c.dispose()
      controller.current = null
      clearInterval(ticker)
      for (const event of ACTIVITY_EVENTS)
        window.removeEventListener(event, activity)
      document.removeEventListener('visibilitychange', visibility)
      document.removeEventListener('freeze', hidden)
      document.removeEventListener('resume', resume)
      window.removeEventListener('focus', focus)
      window.removeEventListener('online', online)
      window.removeEventListener('pageshow', pageshow)
      window.removeEventListener('pagehide', hidden)
    }
  }, [enabled, fetchSnapshot, intervalMs, retryDelaysMs, setNow])

  useEffect(() => {
    if (seed.current === initialData) return
    seed.current = initialData
    if (
      initialStatus === 'ok' &&
      generatedAt !== null &&
      controller.current?.adoptSeed(generatedAt)
    ) {
      currentData.current = initialData
      setData(initialData)
    }
  }, [initialData, generatedAt, initialStatus])

  const retry = useCallback(() => controller.current?.request('manual'), [])
  return {
    data,
    now,
    ...diagnostics,
    failed:
      diagnostics.freshness === 'error' || diagnostics.freshness === 'offline',
    retry,
  }
}
