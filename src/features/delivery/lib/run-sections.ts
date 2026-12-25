import type { DeliveryRunQuery } from '@/types/delivery-run-detail'

export const DELIVERY_RUN_SECTIONS = [
  'Overview',
  'Plan',
  'Steps',
  'Tasks',
  'Orchestration',
  'Briefs',
  'Reports',
  'Decisions',
  'Verification',
  'Development',
  'Runtime',
  'Activity',
  'Transcripts & traces',
] as const

export function runSectionLabels(canViewTranscripts: boolean) {
  return DELIVERY_RUN_SECTIONS.filter(
    (label) => label !== 'Transcripts & traces' || canViewTranscripts
  )
}

/** The visible run section: the URL query when valid, Overview otherwise. */
export function resolveRunSection(
  query: DeliveryRunQuery,
  canViewTranscripts = false
): string {
  const available = new Set(
    runSectionLabels(canViewTranscripts).map((label) => label.toLowerCase())
  )
  return available.has(query.section ?? 'overview')
    ? (query.section ?? 'overview')
    : 'overview'
}
