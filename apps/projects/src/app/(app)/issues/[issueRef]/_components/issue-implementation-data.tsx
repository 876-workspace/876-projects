import Link from 'next/link'
import type { ImplementationRun } from '@876/projects/contracts'
import { AppError } from '@876/ui/app-error'
import { Badge } from '@876/ui/badge'

import { projects } from '@/lib/clients/projects'

type BadgeVariant = 'default' | 'secondary' | 'destructive' | 'outline'

const RUN_BADGE: Record<ImplementationRun['status'], BadgeVariant> = {
  proposed: 'outline',
  planning: 'secondary',
  ready: 'secondary',
  implementing: 'default',
  verifying: 'default',
  blocked: 'destructive',
  completed: 'secondary',
  canceled: 'outline',
  failed: 'destructive',
}

function label(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1).replaceAll('-', ' ')
}

export async function IssueImplementationData({
  orgId,
  issueRef,
}: {
  orgId: string
  issueRef: string
}) {
  const result = await projects.delivery.runs.list(orgId, issueRef)
  if (result.error?.code === 'projects/delivery-disabled') return null
  if (result.error)
    return (
      <AppError
        title="Implementation runs could not be loaded"
        error={result.error}
        variant="banner"
      />
    )

  const runs = [...result.data.data].sort(
    (left, right) => right.number - left.number
  )
  if (runs.length === 0)
    return (
      <section className="876-card space-y-2 p-4 sm:p-5">
        <h2 className="876-section-title">Implementation runs</h2>
        <p className="text-muted-foreground text-sm">
          No implementation runs yet. Runs appear here when an agent starts work
          on this issue.
        </p>
      </section>
    )

  return (
    <section className="876-card min-w-0 p-4 sm:p-5">
      <h2 className="876-section-title">Implementation runs</h2>
      <ol className="mt-3 divide-y divide-[var(--876-surface-border)]">
        {runs.map((run) => (
          <li key={run.id} className="min-w-0 py-3 first:pt-0 last:pb-0">
            <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h3
                  className="truncate text-sm font-semibold"
                  title={run.title}
                >
                  {run.title}
                </h3>
                <p className="text-muted-foreground mt-1 font-mono text-xs">
                  Run #{run.number}
                </p>
              </div>
              <Badge variant={RUN_BADGE[run.status]}>
                <span
                  aria-hidden="true"
                  className="mr-1.5 size-1.5 rounded-full bg-current"
                />
                {label(run.status)}
              </Badge>
            </div>
            {run.workingBranch ? (
              <p className="text-muted-foreground mt-2 font-mono text-xs break-all">
                {run.workingBranch}
                {run.baseBranch ? ` → ${run.baseBranch}` : ''}
              </p>
            ) : null}
            {run.completionSummary ? (
              <p className="text-muted-foreground mt-2 line-clamp-2 max-w-[78ch] text-sm leading-6">
                {run.completionSummary}
              </p>
            ) : null}
            <Link
              href={`/delivery/runs/${encodeURIComponent(run.id)}?issueRef=${encodeURIComponent(issueRef)}`}
              className="text-info mt-2 inline-flex min-h-8 items-center text-[0.8125rem] font-medium hover:underline"
            >
              View run details
            </Link>
          </li>
        ))}
      </ol>
    </section>
  )
}
