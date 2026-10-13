import Link from 'next/link'
import type { Run } from '@876/projects/contracts'

import { projects } from '@/lib/clients/projects'
import { StatusDot, type StatusTone } from '@/design-system/data/status-dot'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import {
  ProjectsSection,
  ProjectsSectionHeader,
} from '@/design-system/primitives/projects-section-header'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

const RUN_TONE: Record<Run['status'], StatusTone> = {
  proposed: 'neutral',
  planning: 'info',
  ready: 'info',
  implementing: 'info',
  verifying: 'info',
  blocked: 'negative',
  completed: 'positive',
  canceled: 'neutral',
  failed: 'negative',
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
      <ProjectsNotice
        title="Runs could not be loaded"
        description={result.error.message}
      />
    )

  const runs = [...result.data.data].sort(
    (left, right) => right.number - left.number
  )
  const latestRun = runs[0]
  const latestRunIsTerminal =
    latestRun && ['completed', 'failed', 'canceled'].includes(latestRun.status)
  const trackingContext = latestRunIsTerminal
    ? await projects.delivery.runs.compactContext(orgId, latestRun.id)
    : null
  if (runs.length === 0)
    return (
      <ProjectsSection aria-label="Runs" className="min-w-0">
        <ProjectsSectionHeader title="Runs" />
        <ProjectsCard>
          <p className="text-fg-muted text-[12.5px]">
            No Runs yet. Runs appear here when an agent starts work on this
            issue.
          </p>
        </ProjectsCard>
      </ProjectsSection>
    )

  return (
    <ProjectsSection aria-label="Runs" className="min-w-0">
      <ProjectsSectionHeader title="Runs" detail={`${runs.length} runs`} />
      <ProjectsCard>
        <ol className="divide-line divide-y">
          {runs.map((run) => (
            <li key={run.id} className="min-w-0 py-3 first:pt-0 last:pb-0">
              <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3
                    className="text-fg truncate text-[13px] font-medium"
                    title={run.title}
                  >
                    {run.title}
                  </h3>
                  <p className="text-fg-muted mt-1 font-mono text-[11.5px]">
                    Run #{run.number}
                  </p>
                </div>
                <StatusDot tone={RUN_TONE[run.status]}>
                  {label(run.status)}
                </StatusDot>
              </div>
              {run.id === latestRun?.id && latestRunIsTerminal ? (
                <p className="text-fg-muted mt-2 text-[11.5px]">
                  Tracking:{' '}
                  {trackingContext && !trackingContext.error
                    ? trackingContext.data.trackingHealth.status.replaceAll(
                        '-',
                        ' '
                      )
                    : 'unavailable'}
                </p>
              ) : null}
              {run.workingBranch ? (
                <p className="text-fg-muted mt-2 font-mono text-[11.5px] break-all">
                  {run.workingBranch}
                  {run.baseBranch ? ` → ${run.baseBranch}` : ''}
                </p>
              ) : null}
              {run.completionSummary ? (
                <p className="text-fg-muted mt-2 line-clamp-2 max-w-[78ch] text-[12.5px] leading-6">
                  {run.completionSummary}
                </p>
              ) : null}
              <Link
                href={`/delivery/runs/${encodeURIComponent(run.id)}?issueRef=${encodeURIComponent(issueRef)}`}
                className="focus-visible:outline-info text-fg mt-2 inline-flex min-h-8 items-center rounded-sm text-[12.5px] font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                View run details
              </Link>
            </li>
          ))}
        </ol>
      </ProjectsCard>
    </ProjectsSection>
  )
}
