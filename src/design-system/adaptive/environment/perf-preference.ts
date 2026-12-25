'use client'

import { ENV_PERF_COOKIE, PERF_TIERS_ENABLED, type PerfTier } from './types'

/** The Reduce visual effects choice in Appearance. */
export type PerfPreference = 'system' | 'on' | 'off'

const PERF_COOKIE = new RegExp(`(?:^|; )${ENV_PERF_COOKIE}=(lite|full)(?:;|$)`)

/** What the device suggests on its own: Save-Data or 4 GB of memory or less. */
export function automaticPerfTier(): PerfTier {
  if (!PERF_TIERS_ENABLED) return 'full'
  const nav = navigator as Navigator & {
    connection?: { saveData?: boolean }
    deviceMemory?: number
  }
  return nav.connection?.saveData ||
    (typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 4)
    ? 'lite'
    : 'full'
}

export function readPerfPreference(): PerfPreference {
  if (!PERF_TIERS_ENABLED) return 'off'
  const match = PERF_COOKIE.exec(document.cookie)
  if (!match) return 'system'
  return match[1] === 'lite' ? 'on' : 'off'
}

/**
 * Saves the choice in the `876_perf` cookie (deleted for System) and updates
 * `data-perf` at once, so heavy effects change without a reload. The
 * environment script reads the same cookie before the next first paint.
 */
export function setPerfPreference(preference: PerfPreference) {
  if (!PERF_TIERS_ENABLED) {
    document.cookie = `${ENV_PERF_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`
    document.documentElement.setAttribute('data-perf', 'full')
    return
  }
  const tier: PerfTier =
    preference === 'on'
      ? 'lite'
      : preference === 'off'
        ? 'full'
        : automaticPerfTier()
  document.cookie =
    preference === 'system'
      ? `${ENV_PERF_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`
      : `${ENV_PERF_COOKIE}=${tier}; Path=/; Max-Age=31536000; SameSite=Lax`
  document.documentElement.setAttribute('data-perf', tier)
}
