export type IssueStatusCategory =
  'triage' | 'backlog' | 'unstarted' | 'started' | 'completed' | 'canceled'

/** Current terminal timestamps describe current state; history lives in activity. */
export function issueLifecycle(category: string, timestamp: bigint) {
  return {
    completedAt: category === 'completed' ? timestamp : null,
    canceledAt: category === 'canceled' ? timestamp : null,
  }
}
