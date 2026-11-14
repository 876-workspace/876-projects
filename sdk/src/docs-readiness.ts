export const DOCS_READINESS_STATES = [
  'current',
  'needs-update',
  'missing',
  'awaiting-approval',
] as const

export type DocsReadinessState = (typeof DOCS_READINESS_STATES)[number]

export const DOCS_READINESS_LABELS: Record<DocsReadinessState, string> = {
  current: 'Up to date',
  'needs-update': 'Out of date',
  missing: 'Not written',
  'awaiting-approval': 'Awaiting approval',
}

export function docsReadiness(page: {
  unitStatus: string | null
  hasPublishedContent: boolean
  awaitingApproval: boolean
}): DocsReadinessState {
  if (page.awaitingApproval) return 'awaiting-approval'
  if (
    page.unitStatus === null ||
    page.unitStatus === 'stub' ||
    !page.hasPublishedContent
  )
    return 'missing'
  if (page.unitStatus === 'stale') return 'needs-update'
  return 'current'
}
