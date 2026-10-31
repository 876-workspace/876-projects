export const REVIEW_ROLLUPS = [
  'NONE',
  'PENDING',
  'APPROVED',
  'CHANGES_REQUESTED',
  'MIXED',
] as const
export type ReviewRollup = (typeof REVIEW_ROLLUPS)[number]

export const CHECKS_ROLLUPS = [
  'UNKNOWN',
  'PENDING',
  'PASSING',
  'FAILING',
  'CANCELLED',
] as const
export type ChecksRollup = (typeof CHECKS_ROLLUPS)[number]

/** Preview links stop displaying 30 days after the last deployment activity. */
export const PREVIEW_DISPLAY_SECONDS = 30 * 24 * 60 * 60

/**
 * Latest state per reviewer decides. Automated reviewers are listed but never
 * decide the rollup, so a bot cannot approve or block on behalf of a person.
 */
export function computeReviewRollup(
  reviewers: readonly { state: string; bot: boolean }[]
): ReviewRollup {
  const humans = reviewers.filter((reviewer) => !reviewer.bot)
  const approved = humans.some((reviewer) => reviewer.state === 'APPROVED')
  const changes = humans.some(
    (reviewer) => reviewer.state === 'CHANGES_REQUESTED'
  )
  if (approved && changes) return 'MIXED'
  if (changes) return 'CHANGES_REQUESTED'
  if (approved) return 'APPROVED'
  if (humans.some((reviewer) => reviewer.state === 'PENDING')) return 'PENDING'
  return 'NONE'
}

/** Rolls up checks recorded for the pull request's current head SHA only. */
export function computeChecksRollup(states: readonly string[]): ChecksRollup {
  if (states.length === 0) return 'UNKNOWN'
  if (states.includes('FAILING')) return 'FAILING'
  if (states.includes('PENDING')) return 'PENDING'
  if (states.includes('CANCELLED')) return 'CANCELLED'
  return 'PASSING'
}

export const isPreviewDisplayed = (lastActivityAt: number, now: number) =>
  now - lastActivityAt <= PREVIEW_DISPLAY_SECONDS
