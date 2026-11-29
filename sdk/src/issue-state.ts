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

/** Human label for an issue priority value (`urgent` → `Urgent`). */
export function formatIssuePriority(priority: string): string {
  return priority.charAt(0).toUpperCase() + priority.slice(1)
}
