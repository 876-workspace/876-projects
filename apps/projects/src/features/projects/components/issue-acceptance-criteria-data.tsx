import type { AcceptanceCriterion } from '@876/projects/contracts'
import { AppError } from '@876/ui/app-error'
import { Badge } from '@876/ui/badge'

import { formatDateTime } from '@876/projects-ui/format-date'

import { projects } from '@/lib/clients/projects'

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
      <AppError
        title="Acceptance criteria could not be loaded"
        error={result.error}
        variant="banner"
      />
    )

  const criteria = [...(result.data?.data ?? [])].sort(
    (left, right) => left.position - right.position
  )
  if (!criteria.length) return null

  const verifiedCount = criteria.filter(isVerified).length

  return (
    <section className="876-card min-w-0 space-y-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-foreground text-sm font-semibold">
          Acceptance criteria
        </h2>
        <span className="text-muted-foreground text-xs tabular-nums">
          {verifiedCount} of {criteria.length} verified
        </span>
      </div>
      <div
        role="progressbar"
        aria-label="Acceptance criteria verified"
        aria-valuemin={0}
        aria-valuemax={criteria.length}
        aria-valuenow={verifiedCount}
        className="bg-muted h-1.5 overflow-hidden rounded-full"
      >
        <div
          className="bg-success h-full rounded-full"
          style={{ width: `${(verifiedCount / criteria.length) * 100}%` }}
        />
      </div>
      <ul className="divide-border/70 divide-y">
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
                  'mt-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded border text-[0.625rem] font-bold',
                  verified
                    ? 'border-success bg-success text-background'
                    : 'border-border bg-background text-transparent',
                ].join(' ')}
              >
                ✓
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm leading-5">{criterion.description}</p>
                {verified && verifier && criterion.verifiedAt !== null ? (
                  <p className="text-muted-foreground mt-1 text-xs">
                    Verified by {verifier} on{' '}
                    {formatDateTime(criterion.verifiedAt)}
                  </p>
                ) : null}
              </div>
              <Badge
                variant={verified ? 'success' : 'outline'}
                className="shrink-0 capitalize"
              >
                {criterion.status}
              </Badge>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
