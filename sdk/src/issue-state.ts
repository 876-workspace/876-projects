import type { Issue } from './contracts.js'

/**
 * Whether an issue has reached a terminal state. Prefers the workflow
 * state's category and falls back to the legacy status value.
 */
export function isIssueTerminal(issue: Issue): boolean {
  const category = issue.state?.category
  return (
    category === 'completed' ||
    category === 'canceled' ||
    issue.status === 'done' ||
    issue.status === 'canceled'
  )
}

/**
 * Whether an issue is actively being worked. Prefers the workflow state's
 * category and falls back to the legacy status value.
 */
export function isIssueStarted(issue: Issue): boolean {
  return (
    issue.state?.category === 'started' ||
    issue.status === 'in-progress' ||
    issue.status === 'in-review'
  )
}

/** Creator id of the standing Issue that holds agent sessions started without an Issue. */
export const STANDING_ISSUE_ACTOR_ID = 'agent-sessions:standing'

/** The standing no-Issue bucket: bookkeeping for sessions, never work. */
export function isStandingIssue(issue: Issue): boolean {
  return issue.creatorActorId === STANDING_ISSUE_ACTOR_ID
}

/**
 * Whether an Issue belongs under "Active work": a live session holds it, or it
 * is genuinely in progress. An Issue waiting in review, left started by a
 * merged change, or the standing bucket is not being worked on.
 */
export function isIssueActiveWork(
  issue: Issue,
  hasLiveSession: boolean
): boolean {
  if (isStandingIssue(issue) || isIssueTerminal(issue)) return false
  if (hasLiveSession) return true
  if (issue.status === 'in-review') return false
  return issue.state?.category === 'started' || issue.status === 'in-progress'
}

/** Human label for an issue priority value (`urgent` → `Urgent`). */
export function formatIssuePriority(priority: string): string {
  return priority.charAt(0).toUpperCase() + priority.slice(1)
}
