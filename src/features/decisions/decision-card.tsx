import Link from 'next/link'
import { Badge } from '@/design-system/primitives/badge'
import { decisionStatusLabel, decisionStatusTone } from './decision-status'
import { Spinner } from '@/components/ui/components/spinner'

export type ResolvedDecision = {
  id: string
  displayId: string | null
  planKey: string | null
  title: string
  status: string
  bodyMarkdown: string
  supersededBy: { displayId: string | null } | null
  href: string
}

export type DecisionCardState =
  | { kind: 'loading' }
  | { kind: 'unavailable' }
  | { kind: 'loaded'; decision: ResolvedDecision }

/** The body of a decision hover card. */
export function DecisionCard({ state }: { state: DecisionCardState }) {
  if (state.kind === 'loading')
    return (
      <span>
        <Spinner />
      </span>
    )
  if (state.kind === 'unavailable') return <span>Decision not available.</span>
  const { decision } = state
  return (
    <span className="flex flex-col gap-2 text-left">
      <span className="flex flex-wrap items-start justify-between gap-2">
        <span className="text-sm font-semibold">
          {decision.displayId ? `${decision.displayId} ` : ''}
          {decision.title}
        </span>
        <Badge tone={decisionStatusTone(decision.status)}>
          {decisionStatusLabel(decision.status)}
        </Badge>
      </span>
      <span className="text-fg-muted block text-xs whitespace-pre-wrap">
        {decision.bodyMarkdown}
      </span>
      {decision.supersededBy ? (
        <span className="text-xs">
          Superseded by {decision.supersededBy.displayId}.
        </span>
      ) : null}
      <Link
        href={decision.href}
        className="text-info text-xs font-medium underline underline-offset-4"
      >
        Open decision
      </Link>
    </span>
  )
}
