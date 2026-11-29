import Link from 'next/link'

export function decisionRecordHref(projectId: string, decisionId: string) {
  return `/projects/${encodeURIComponent(projectId)}/decisions/${encodeURIComponent(decisionId)}`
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
