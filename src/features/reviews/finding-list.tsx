import { StatusChip } from '@/design-system/data/status-dot'
import type { ReviewFinding } from '@876/projects/reviews'
import { FindingActions } from './finding-actions'
import {
  FINDING_STATUS_LABEL,
  FINDING_STATUS_TONE,
  SEVERITY_LABEL,
  SEVERITY_TONE,
  findingLabel,
  formatReviewDate,
} from './review-labels'

export function FindingList({
  findings,
  canWrite,
}: {
  findings: ReviewFinding[]
  canWrite: boolean
}) {
  if (findings.length === 0)
    return <p className="text-fg-muted text-small">No findings.</p>
  return (
    <ul aria-label="Findings" className="flex flex-col gap-3">
      {[...findings]
        .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
        .map((finding) => (
          <li key={finding.id} className="border-line rounded-md border p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-small font-medium">
                {findingLabel(finding.position)}
              </span>
              <span className="text-small">{finding.title}</span>
              <StatusChip tone={SEVERITY_TONE[finding.severity]}>
                Severity: {SEVERITY_LABEL[finding.severity]}
              </StatusChip>
              <StatusChip tone={FINDING_STATUS_TONE[finding.status]}>
                Status: {FINDING_STATUS_LABEL[finding.status]}
              </StatusChip>
            </div>
            <p className="text-fg-muted text-caption mt-1">
              Cause: {finding.cause}
            </p>
            {finding.remediations.length > 0 ? (
              <details className="mt-2">
                <summary className="text-small cursor-pointer">
                  Remediation history
                </summary>
                <ol className="mt-1 flex flex-col gap-1">
                  {finding.remediations.map((remediation) => (
                    <li key={remediation.id} className="text-caption">
                      {formatReviewDate(remediation.createdAt)} ·{' '}
                      {remediation.outcome}
                      {remediation.noteMarkdown
                        ? ` · ${remediation.noteMarkdown}`
                        : ''}
                    </li>
                  ))}
                </ol>
              </details>
            ) : null}
            <FindingActions
              findingId={finding.id}
              status={finding.status}
              canWrite={canWrite}
            />
          </li>
        ))}
    </ul>
  )
}
