import type { FleetUsageSummary } from '@876/projects/contracts'

/** Whose usage is shown; one browser may hold readings for several. */
export type UsageViewer = { orgId: string; userId: string }

/** `allUsage` is false when the usage dashboards module is off. */
export type UsageSummaryResponse = FleetUsageSummary & { allUsage?: boolean }

export type StoredUsageSummary = {
  /** When the summary was received, epoch seconds. */
  savedAt: number
  summary: UsageSummaryResponse
}

/** `loading` only while there is nothing to show; `denied` when the server refuses. */
export type UsagePhase = 'loading' | 'ready' | 'failed' | 'denied'

export type UsageSummaryState = {
  summary: UsageSummaryResponse | null
  phase: UsagePhase
  /** The shown summary came from storage or the latest request failed. */
  old: boolean
  /** The latest request failed, whether or not an earlier summary is shown. */
  refreshFailed: boolean
  /** When the shown summary was received, epoch seconds. */
  receivedAt: number | null
  offline: boolean
  refreshing: boolean
  refresh: () => void
  now: number
  timeZone?: string
}
