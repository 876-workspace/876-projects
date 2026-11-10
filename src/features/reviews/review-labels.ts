import type { StatusTone } from '@/design-system/data/status-dot'
import type {
  FindingSeverity,
  FindingStatus,
  ReviewVerdict,
} from '@876/projects/reviews'

/** `F01` for the first finding of a review: position is zero-based. */
export function findingLabel(position: number): string {
  return `F${String(position + 1).padStart(2, '0')}`
}

export const VERDICT_LABEL: Record<ReviewVerdict, string> = {
  accepted: 'Accepted',
  changes_requested: 'Changes requested',
  blocked: 'Blocked',
  inconclusive: 'Inconclusive',
}

export const VERDICT_TONE: Record<ReviewVerdict, StatusTone> = {
  accepted: 'positive',
  changes_requested: 'warning',
  blocked: 'negative',
  inconclusive: 'neutral',
}

export const SEVERITY_LABEL: Record<FindingSeverity, string> = {
  critical: 'Critical',
  major: 'Major',
  minor: 'Minor',
  suggestion: 'Suggestion',
}

export const SEVERITY_TONE: Record<FindingSeverity, StatusTone> = {
  critical: 'negative',
  major: 'warning',
  minor: 'info',
  suggestion: 'neutral',
}

export const FINDING_STATUS_LABEL: Record<FindingStatus, string> = {
  open: 'Open',
  addressed: 'Addressed',
  verified: 'Verified',
  dismissed: 'Dismissed',
}

export const FINDING_STATUS_TONE: Record<FindingStatus, StatusTone> = {
  open: 'warning',
  addressed: 'info',
  verified: 'positive',
  dismissed: 'neutral',
}

export function formatReviewDate(seconds: number): string {
  return new Date(seconds * 1000).toISOString().slice(0, 10)
}

/** Rates the API cannot compute are null: they print "n/a", never 0. */
export function formatRate(value: number | null): string {
  return value === null ? 'n/a' : `${Math.round(value * 100)}%`
}

export function formatFigure(value: number | null): string {
  return value === null ? 'n/a' : String(Math.round(value * 100) / 100)
}

/** The first line of evidence, as plain text. */
export function firstEvidenceLine(
  evidence: import('@876/projects/reviews').FindingEvidence[]
): string | null {
  const first = evidence[0]
  if (!first) return null
  switch (first.kind) {
    case 'file':
      return first.startLine
        ? `${first.path}:${first.startLine}${first.endLine ? `-${first.endLine}` : ''}`
        : first.path
    case 'revision':
      return first.sha
    case 'diff':
      return first.path ?? first.headRevision ?? 'Diff'
    case 'verification':
      return `Verification ${first.id}`
    case 'criterion':
    case 'note':
      return first.text
    case 'decision':
      return `Decision ${first.id}`
  }
}
