import type { IssueDependencySatisfiedWhen } from './issue-links.schemas.js'

/**
 * What releases a dependency. The predecessor Issue satisfies it when:
 * - completed: it is done (the default);
 * - merged: a linked pull request is merged;
 * - deployed: a deployment is recorded on it and has not failed;
 * - accepted: an Execution on one of its Runs is accepted.
 * A canceled predecessor releases every rule: the work was dropped.
 */
export type SatisfactionEvidence = {
  merged: boolean
  deployed: boolean
  accepted: boolean
}

type Where = Record<string, unknown>

/** Issue filters that read each kind of evidence. One source for the filter and the summary. */
export const MERGED_EVIDENCE: Where = {
  developmentLinks: {
    some: {
      kind: 'pull-request',
      OR: [{ state: 'merged' }, { codePullRequest: { state: 'merged' } }],
    },
  },
}

export const DEPLOYED_EVIDENCE: Where = {
  developmentLinks: {
    some: {
      kind: { in: ['deploy', 'deployment'] },
      OR: [{ state: null }, { state: 'succeeded' }],
    },
  },
}

export const ACCEPTED_EVIDENCE: Where = {
  runs: { some: { executions: { some: { accepted: true } } } },
}

export const EVIDENCE_WHERE: Record<
  Exclude<IssueDependencySatisfiedWhen, 'completed'>,
  Where
> = {
  merged: MERGED_EVIDENCE,
  deployed: DEPLOYED_EVIDENCE,
  accepted: ACCEPTED_EVIDENCE,
}

/** True when the predecessor, in this state, no longer holds the successor. */
export function dependencyReleased(
  satisfiedWhen: string,
  predecessor: { completed: boolean; canceled: boolean },
  evidence: SatisfactionEvidence | undefined
): boolean {
  if (predecessor.canceled) return true
  if (satisfiedWhen === 'merged') return evidence?.merged === true
  if (satisfiedWhen === 'deployed') return evidence?.deployed === true
  if (satisfiedWhen === 'accepted') return evidence?.accepted === true
  return predecessor.completed
}
