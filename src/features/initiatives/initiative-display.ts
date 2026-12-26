import type { Initiative, InitiativeRollup } from '@876/projects/contracts'

import type { StatusTone } from '@/features/projects/status-tones'
import { formatDate } from '@/features/projects/format-date'

export type InitiativeStatus = Initiative['status']
export type InitiativeHealth = Initiative['health']
export type InitiativePriority = Initiative['priority']
export type DatePrecision = Initiative['targetDatePrecision']

export const STATUS_LABEL: Record<InitiativeStatus, string> = {
  proposed: 'Proposed',
  planned: 'Planned',
  active: 'Active',
  completed: 'Completed',
  canceled: 'Canceled',
}

export const HEALTH_LABEL: Record<InitiativeHealth, string> = {
  'no-signal': 'No health signal',
  'on-track': 'On track',
  'at-risk': 'At risk',
  'off-track': 'Off track',
}

export const PRIORITY_LABEL: Record<InitiativePriority, string> = {
  none: 'No priority',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  urgent: 'Urgent',
}

export const PRECISION_LABEL: Record<DatePrecision, string> = {
  year: 'Year',
  half: 'Half',
  quarter: 'Quarter',
  month: 'Month',
  day: 'Day',
}

export function initiativeStatusTone(status: InitiativeStatus): StatusTone {
  if (status === 'active') return 'info'
  if (status === 'completed') return 'positive'
  return 'neutral'
}

export function initiativeHealthTone(health: InitiativeHealth): StatusTone {
  if (health === 'on-track') return 'positive'
  if (health === 'at-risk') return 'warning'
  if (health === 'off-track') return 'negative'
  return 'neutral'
}

/** A date at the precision it was entered: "Q2 2026", never a false day. */
export function formatPrecisionDate(
  seconds: number | null,
  precision: DatePrecision
): string {
  if (seconds === null) return 'Not set'
  const date = new Date(seconds * 1000)
  const year = date.getUTCFullYear()
  const month = date.getUTCMonth()
  if (precision === 'year') return String(year)
  if (precision === 'half') return `H${month < 6 ? 1 : 2} ${year}`
  if (precision === 'quarter') return `Q${Math.floor(month / 3) + 1} ${year}`
  if (precision === 'month')
    return date.toLocaleDateString('en-US', {
      timeZone: 'UTC',
      month: 'short',
      year: 'numeric',
    })
  return formatDate(seconds)
}

/** `null` is "No progress data" and is never rendered as 0%. */
export function progressText(
  rollup: Pick<InitiativeRollup, 'percentage'> | null | undefined
): string {
  if (!rollup || rollup.percentage === null) return 'No progress data'
  return `${Math.round(rollup.percentage)}%`
}

export function progressCounts(rollup: InitiativeRollup): string {
  const parts = [
    `${rollup.measurableProjects} measurable`,
    `${rollup.unknownProgressProjects} unknown`,
  ]
  return `${parts.join(', ')} of ${rollup.totalProjects} ${
    rollup.totalProjects === 1 ? 'Project' : 'Projects'
  }`
}

export type HealthRollupSummary = {
  words: string
  tone: StatusTone
  label: string
}

/** The Active Projects health rollup in words, with its worst colour. */
export function summarizeHealthRollup(
  rollup: Pick<InitiativeRollup, 'activeProjectsHealth'> | null | undefined
): HealthRollupSummary {
  const h = rollup?.activeProjectsHealth
  if (!h || h.onTrack + h.atRisk + h.offTrack + h.noUpdate === 0)
    return { words: 'No active Projects', tone: 'neutral', label: 'None' }
  const words = [
    h.offTrack ? `${h.offTrack} off track` : null,
    h.atRisk ? `${h.atRisk} at risk` : null,
    h.onTrack ? `${h.onTrack} on track` : null,
    h.noUpdate ? `${h.noUpdate} no update` : null,
  ]
    .filter(Boolean)
    .join(', ')
  if (h.offTrack) return { words, tone: 'negative', label: 'Off track' }
  if (h.atRisk) return { words, tone: 'warning', label: 'At risk' }
  if (h.onTrack) return { words, tone: 'positive', label: 'On track' }
  return { words, tone: 'neutral', label: 'No update' }
}
