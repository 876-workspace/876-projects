export type IssueStatusCategory =
  'triage' | 'backlog' | 'unstarted' | 'started' | 'completed' | 'canceled'

type CurrentLifecycle = {
  category: string | null | undefined
  completedAt: bigint | number | null
  canceledAt: bigint | number | null
}

/**
 * Current terminal timestamps describe current state; history lives in activity.
 * Pass `current` when updating an existing Issue so a move within one terminal
 * category keeps its time. The category must match too: integration writes can
 * change the state without clearing the timestamps.
 */
export function issueLifecycle(
  category: string,
  timestamp: bigint,
  current?: CurrentLifecycle
) {
  const kept = current?.category === category ? current : undefined
  return {
    completedAt:
      category === 'completed' ? BigInt(kept?.completedAt ?? timestamp) : null,
    canceledAt:
      category === 'canceled' ? BigInt(kept?.canceledAt ?? timestamp) : null,
  }
}
