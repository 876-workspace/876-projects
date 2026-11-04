import type { PullRequestTrigger } from '../development-links/index.js'

/** The facts of a pull request that decide which development events fire. */
export type PullRequestFacts = {
  state: string
  draft: boolean
  reviewState: string
  checksState: string
  mergeableState: string | null
}

const BLOCKING_MERGEABLE = new Set(['blocked', 'dirty', 'behind', 'draft'])

/** Approved, green, not a draft, and GitHub does not report it as blocked. */
export function isReadyForMerge(facts: PullRequestFacts): boolean {
  return (
    facts.state === 'open' &&
    !facts.draft &&
    facts.reviewState === 'APPROVED' &&
    facts.checksState === 'PASSING' &&
    !BLOCKING_MERGEABLE.has(facts.mergeableState ?? '')
  )
}

/**
 * Derives development events from a state transition. A null `before` is a
 * pull request seen for the first time. Replays and older observations change
 * nothing, so they derive nothing.
 */
export function derivePullRequestTriggers(
  before: PullRequestFacts | null,
  after: PullRequestFacts
): PullRequestTrigger[] {
  const triggers: PullRequestTrigger[] = []
  const wasOpen = before?.state === 'open'
  const isOpen = after.state === 'open'
  if (isOpen && !wasOpen) {
    triggers.push('development.pull-request.opened')
    triggers.push(
      after.draft
        ? 'development.pull-request.drafted'
        : 'development.pull-request.ready'
    )
  } else if (isOpen && before && before.draft !== after.draft) {
    triggers.push(
      after.draft
        ? 'development.pull-request.drafted'
        : 'development.pull-request.ready'
    )
  }
  if (after.state === 'merged' && before?.state !== 'merged')
    triggers.push('development.pull-request.merged')
  else if (after.state === 'closed' && before?.state !== 'closed')
    triggers.push('development.pull-request.closed')
  if (isOpen) {
    if (before?.reviewState !== after.reviewState || !before) {
      if (after.reviewState === 'APPROVED')
        triggers.push('development.pull-request.approved')
      else if (after.reviewState === 'CHANGES_REQUESTED')
        triggers.push('development.pull-request.changes-requested')
      else if (after.reviewState === 'PENDING')
        triggers.push('development.pull-request.review-requested')
    }
    if (before?.checksState !== after.checksState || !before) {
      if (after.checksState === 'PASSING')
        triggers.push('development.pull-request.checks-passed')
      else if (after.checksState === 'FAILING')
        triggers.push('development.pull-request.checks-failed')
    }
    if (isReadyForMerge(after) && !(before && isReadyForMerge(before)))
      triggers.push('development.pull-request.ready-for-merge')
  }
  return triggers
}
