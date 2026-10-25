import type { AcceptanceCriterion } from '@876/projects/contracts'
import { CheckIcon } from '@/components/ui/icons'

import { formatDateTime } from '@/features/projects/format-date'

import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { StatusDot } from '@/design-system/data/status-dot'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import {
  ProjectsSection,
  ProjectsSectionHeader,
} from '@/design-system/primitives/projects-section-header'

function isVerified(criterion: AcceptanceCriterion) {
  return criterion.status === 'passed' || criterion.status === 'waived'
}

export async function IssueAcceptanceCriteriaData({
  orgId,
  issueId,
  userLabels,
}: {
  orgId: string
  issueId: string
  userLabels: Readonly<Record<string, string>>
}) {
  const result = await projects.delivery.acceptanceCriteria.list(orgId, issueId)
  if (result.error?.code === 'projects/delivery-disabled') return null
  if (result.error)
    return (
      <ProjectsNotice
        title="Acceptance criteria could not be loaded"
        description={result.error.message}
      />
    )

  const criteria = [...(result.data?.data ?? [])].sort(
    (left, right) => left.position - right.position
  )
  if (!criteria.length) return null

  const verifiedCount = criteria.filter(isVerified).length

  return (
    <ProjectsSection aria-label="Acceptance criteria">
      <ProjectsSectionHeader
        title="Acceptance criteria"
        detail={`${verifiedCount} of ${criteria.length} verified`}
      />
      <ProjectsCard>
        <div
          role="progressbar"
          aria-label="Acceptance criteria verified"
          aria-valuemin={0}
          aria-valuemax={criteria.length}
          aria-valuenow={verifiedCount}
          className="bg-surface-2 h-1.5 overflow-hidden rounded-full"
        >
          <div
            className="bg-good h-full rounded-full"
            style={{ width: `${(verifiedCount / criteria.length) * 100}%` }}
          />
        </div>
        <ul className="divide-line mt-3 divide-y">
          {criteria.map((criterion) => {
            const verified = isVerified(criterion)
            const verifier = criterion.verifiedByUserId
              ? (userLabels[criterion.verifiedByUserId] ?? 'Unknown member')
              : criterion.verifiedByExecutionId
                ? 'Agent execution'
                : null

            return (
              <li
                key={criterion.id}
                className="flex min-w-0 items-start gap-3 py-3 first:pt-1 last:pb-1"
              >
                <span
                  aria-hidden="true"
                  className={[
                    'mt-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded border',
                    verified
                      ? 'border-good bg-good text-primary-fg'
                      : 'border-line bg-surface text-transparent',
                  ].join(' ')}
                >
                  <CheckIcon className="size-3" strokeWidth={3} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-fg text-small leading-5">
                    {criterion.description}
                  </p>
                  {verified && verifier && criterion.verifiedAt !== null ? (
                    <p className="text-fg-muted text-caption mt-1">
                      Verified by {verifier} on{' '}
                      {formatDateTime(criterion.verifiedAt)}
                    </p>
                  ) : null}
                </div>
                <StatusDot
                  tone={verified ? 'positive' : 'neutral'}
                  className="shrink-0 capitalize"
                >
                  {criterion.status}
                </StatusDot>
              </li>
            )
          })}
        </ul>
      </ProjectsCard>
    </ProjectsSection>
  )
}
