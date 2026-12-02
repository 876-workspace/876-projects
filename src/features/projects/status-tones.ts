import type { Project } from '@876/projects/contracts'

export type StatusTone =
  'positive' | 'negative' | 'info' | 'warning' | 'neutral'

/** Maps a workflow state category to its semantic dot tone. */
export function toneForStateCategory(
  category: string | undefined,
  waiting = false
): StatusTone {
  if (waiting) return 'warning'
  if (category === 'completed') return 'positive'
  if (category === 'in-progress' || category === 'started') return 'info'
  return 'neutral'
}

/**
 * One mapping from record state to semantic tone, so a project that is
 * "At risk" carries the same tone on the list, the detail rail, Home, and
 * reports. Domain-specific states (automation runs, imports, webhooks)
 * keep their own local mapping.
 */
export function projectStatusTone(status: Project['status']): StatusTone {
  switch (status) {
    case 'active':
      return 'info'
    case 'paused':
      return 'warning'
    case 'completed':
      return 'positive'
    default:
      return 'neutral'
  }
}

export function projectHealthTone(health: Project['health']): StatusTone {
  switch (health) {
    case 'on-track':
      return 'positive'
    case 'at-risk':
      return 'warning'
    case 'off-track':
      return 'negative'
    default:
      return 'neutral'
  }
}

/** Accepts a legacy issue status or a workflow state category. */
export function issueStatusTone(status: string): StatusTone {
  switch (status) {
    case 'completed':
    case 'done':
      return 'positive'
    case 'started':
    case 'in-progress':
    case 'in-review':
      return 'info'
    default:
      return 'neutral'
  }
}

export function issuePriorityTone(priority: string): StatusTone {
  switch (priority) {
    case 'urgent':
      return 'negative'
    case 'high':
      return 'warning'
    default:
      return 'neutral'
  }
}
