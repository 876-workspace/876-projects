'use client'

import { useParams, usePathname } from 'next/navigation'
import { useReportWebVitals } from 'next/web-vitals'
import { useCallback, useEffect, useRef } from 'react'

import { sizeClassForWidth } from '../environment/breakpoints'
import { takeTimings } from './timing-queue'
import {
  FULL_TIER_SAMPLE_RATE,
  MAX_TIMINGS_PER_BATCH,
  MAX_VITALS_PER_BATCH,
  VITAL_NAMES,
  routePattern,
  type Timing,
  reportedRoute,
  type Vital,
  type VitalsBatch,
} from './vitals'

export const VITALS_ENDPOINT = '/api/vitals'

type Connection = { effectiveType?: string }

function connectionType(): VitalsBatch['connection'] {
  const type = (navigator as Navigator & { connection?: Connection }).connection
    ?.effectiveType
  return type === 'slow-2g' || type === '2g' || type === '3g' || type === '4g'
    ? type
    : 'unknown'
}

function perfTier(): VitalsBatch['perfTier'] {
  return document.documentElement.getAttribute('data-perf') === 'lite'
    ? 'lite'
    : 'full'
}

/** Sends one page view's measurements; a no-op when there are none. */
export function sendVitals(
  route: string,
  metrics: Vital[],
  timings: Timing[] = []
) {
  if (metrics.length + timings.length === 0) return
  if (typeof navigator.sendBeacon !== 'function') return
  const batch: VitalsBatch = {
    route: reportedRoute(route),
    sizeClass: sizeClassForWidth(window.innerWidth),
    perfTier: perfTier(),
    connection: connectionType(),
    buildId: process.env.NEXT_PUBLIC_BUILD_ID ?? 'unknown',
    metrics: metrics.slice(0, MAX_VITALS_PER_BATCH),
    timings: timings.slice(0, MAX_TIMINGS_PER_BATCH),
  }
  navigator.sendBeacon(
    VITALS_ENDPOINT,
    new Blob([JSON.stringify(batch)], { type: 'application/json' })
  )
}

/** Whether this page load reports: every lite view, a quarter of the rest. */
export function shouldSample(tier: VitalsBatch['perfTier'], roll: number) {
  return tier === 'lite' || roll < FULL_TIER_SAMPLE_RATE
}

/**
 * Collects Core Web Vitals and page timings for each page view and sends them
 * in one beacon to `/api/vitals` when the page is hidden or the route changes.
 * Mounted in the root layout.
 */
export function WebVitalsReporter() {
  const pathname = usePathname()
  const params = useParams()
  const route = routePattern(
    pathname ?? '/',
    (params ?? {}) as Record<string, string | string[] | undefined>
  )
  const routeRef = useRef(route)
  const pending = useRef<Vital[]>([])
  const sampled = useRef<boolean | null>(null)

  useReportWebVitals((metric) => {
    sampled.current ??= shouldSample(perfTier(), Math.random())
    if (!sampled.current) return
    if (!(VITAL_NAMES as readonly string[]).includes(metric.name)) return
    pending.current.push({
      name: metric.name as Vital['name'],
      value: metric.value,
      rating: metric.rating,
    })
  })

  const flush = useCallback(() => {
    const metrics = pending.current.splice(0)
    const timings = takeTimings()
    if (metrics.length + timings.length === 0) return

    // A page view can hold timings and no vitals: sample it the same way.
    sampled.current ??= shouldSample(perfTier(), Math.random())
    if (sampled.current) sendVitals(routeRef.current, metrics, timings)
  }, [])

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', flush)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', flush)
    }
  }, [flush])

  // A client navigation ends the page view: send what the last route gathered.
  useEffect(() => {
    if (routeRef.current === route) return
    flush()
    routeRef.current = route
  }, [route, flush])

  return null
}
