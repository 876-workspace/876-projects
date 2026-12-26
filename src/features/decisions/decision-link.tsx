import Link from 'next/link'
import type { DecisionInboxItem } from '@876/projects/contracts'

export function decisionRecordHref(projectId: string, decisionId: string) {
  return `/projects/${encodeURIComponent(projectId)}/decisions/${encodeURIComponent(decisionId)}`
}

/** Where a decision was made: its plan or its run. */
export function decisionScopeHref(
  projectId: string,
  { planId, runId }: DecisionInboxItem['scope']
): string | null {
  if (planId)
    return `/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(planId)}`
  return runId ? `/runs/${encodeURIComponent(runId)}` : null
}

export function DecisionLink({
  projectId,
  decision,
}: {
  projectId: string
  decision: { id: string; displayId: string | null; title: string; status: string }
}) {
  return (
    <>
      <Link
        href={decisionRecordHref(projectId, decision.id)}
        className="underline underline-offset-4"
      >
        {decision.displayId ? `${decision.displayId} ` : ''}{decision.title}
      </Link>
      {decision.status === 'superseded' ? ' · Superseded' : null}
    </>
  )
}
