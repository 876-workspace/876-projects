import { StatusChip } from '@/design-system/data/status-dot'
import type { ReviewFinding } from '@876/projects/reviews'
import {
  FINDING_STATUS_LABEL,
  FINDING_STATUS_TONE,
  SEVERITY_LABEL,
  SEVERITY_TONE,
  firstEvidenceLine,
} from './review-labels'

export type FindingCardState =
  | { kind: 'loading' }
  | { kind: 'unavailable' }
  | { kind: 'loaded'; finding: ReviewFinding }

/** The body of a finding hover card. */
export function FindingCard({ state }: { state: FindingCardState }) {
  if (state.kind === 'loading') return <span>Loading…</span>
  if (state.kind === 'unavailable') return <span>Finding not available.</span>
  const { finding } = state
  const evidence = firstEvidenceLine(finding.evidence)
  return (
    <span className="flex flex-col gap-2 text-left">
      <span className="text-sm font-semibold">{finding.title}</span>
      <span className="flex flex-wrap gap-2">
        <StatusChip tone={SEVERITY_TONE[finding.severity]}>
          Severity: {SEVERITY_LABEL[finding.severity]}
        </StatusChip>
        <StatusChip tone={FINDING_STATUS_TONE[finding.status]}>
          Status: {FINDING_STATUS_LABEL[finding.status]}
        </StatusChip>
      </span>
      <span className="text-fg-muted block text-xs">
        Category: {finding.category} · Cause: {finding.cause}
      </span>
      {evidence ? (
        <span className="text-fg-muted block text-xs break-words">
          Evidence: {evidence}
        </span>
      ) : null}
    </span>
  )
}
