import Link from 'next/link'
import type { ReactNode } from 'react'
import type { Run } from '@876/projects/contracts'

import { projects } from '@/lib/clients/projects'
import { Badge } from '@/design-system/primitives/badge'
import type { StatusTone } from '@/features/projects/status-tones'
import { IssueAgentWorkSummary } from '@/features/projects/components/issue-agent-work-summary'
import { runLabel } from '@/features/delivery/lib/run-label'
import { Callout } from '@/design-system/data/callout'
import { Section, SectionHeader } from '@/components/patterns/section'
import { Card, CardContent } from '@/design-system/data/card'
import { IssueDeliveryStrip } from './issue-delivery-strip.js'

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
  projection,
  children,
}: {
  orgId: string
  issueRef: string
  /** The Issue's run-state read, shared with the section that renders it. */
  projection?: ReturnType<typeof projects.delivery.issueProjection.forIssue>
  /** Rendered between the delivery summary and the Run list. */
  children?: ReactNode
}) {
  const result = await projects.delivery.runs.list(orgId, issueRef)
  if (result.error?.code === 'projects/delivery-disabled') return null
  if (result.error)
    return (
      <>
        {children}
        <Callout tone="negative" role="alert" label="Runs could not be loaded">
          {result.error.message}
        </Callout>
      </>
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
  const agentWork = await Promise.all(
    runs.slice(0, 5).map(async (run) => {
      const [executions, tasks] = await Promise.all([
        projects.delivery.executions.list(orgId, run.id),
        projects.delivery.tasks.list(orgId, run.id),
      ])
      return {
        runId: run.id,
        executions: executions.data?.data ?? [],
        tasks: tasks.data?.data ?? [],
        executionsFailed: Boolean(executions.error),
      }
    })
  )
  const projectionResult = await projection
  const strip = (
    <IssueDeliveryStrip
      runs={runs}
      executions={
        agentWork.some((entry) => entry.executionsFailed)
          ? null
          : agentWork.flatMap((entry) => entry.executions)
      }
      executionRunCount={agentWork.length}
      projection={projectionResult?.data ?? null}
    />
  )
  if (runs.length === 0)
    return (
      <>
        {strip}
        {children}
        <Section aria-label="Runs" className="min-w-0">
          <SectionHeader title="Runs" />
          <Card>
            <CardContent>
              <p className="text-fg-muted text-small">
                No Runs yet. Runs appear here when an agent starts work on this
                issue.
              </p>
            </CardContent>
          </Card>
        </Section>
      </>
    )

  return (
    <>
      {strip}
      {children}
      <Section aria-label="Runs" className="min-w-0">
        <SectionHeader title="Runs" detail={`${runs.length} runs`} />
        <Card>
          <CardContent>
            <ol className="divide-line divide-y">
              {runs.map((run) => (
                <li key={run.id} className="min-w-0 py-3 first:pt-0 last:pb-0">
                  <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3
                        className="text-fg text-small truncate font-medium"
                        title={run.title}
                      >
                        {run.title}
                      </h3>
                      <p className="text-fg-muted text-caption mt-1 font-mono">
                        {runLabel({
                          issueIdentifier: issueRef,
                          title: run.title,
                          number: run.number,
                        })}
                      </p>
                    </div>
                    <Badge variant="dot" tone={RUN_TONE[run.status]}>
                      {label(run.status)}
                    </Badge>
                  </div>
                  {run.id === latestRun?.id && latestRunIsTerminal ? (
                    <p className="text-fg-muted text-caption mt-2">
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
                    <p className="text-fg-muted text-caption mt-2 font-mono break-all">
                      {run.workingBranch}
                      {run.baseBranch ? ` → ${run.baseBranch}` : ''}
                    </p>
                  ) : null}
                  {run.completionSummary ? (
                    <p className="text-fg-muted text-small mt-2 line-clamp-2 max-w-[78ch] leading-6">
                      {run.completionSummary}
                    </p>
                  ) : null}
                  <IssueAgentWorkSummary
                    executions={
                      agentWork.find((entry) => entry.runId === run.id)
                        ?.executions ?? []
                    }
                    tasks={
                      agentWork.find((entry) => entry.runId === run.id)
                        ?.tasks ?? []
                    }
                  />
                  <Link
                    href={`/runs/${encodeURIComponent(run.id)}?issueRef=${encodeURIComponent(issueRef)}`}
                    className="focus-visible:outline-info text-fg text-small mt-2 inline-flex min-h-8 items-center rounded-sm font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    View run details
                  </Link>
                  <nav
                    aria-label={`Run ${run.number} implementation`}
                    className="text-small mt-2 flex flex-wrap gap-x-4 gap-y-2"
                  >
                    {run.planId ? (
                      <Link
                        href={`/projects/${encodeURIComponent(run.projectId)}/plans/${encodeURIComponent(run.planId)}`}
                        className="hover:underline"
                      >
                        Linked plan
                      </Link>
                    ) : null}
                    {[
                      'Steps',
                      'Briefs',
                      'Reports',
                      'Decisions',
                      'Verification',
                      'Development',
                    ].map((section) => (
                      <Link
                        key={section}
                        href={`/runs/${encodeURIComponent(run.id)}?issueRef=${encodeURIComponent(issueRef)}&section=${section.toLowerCase()}`}
                        className="hover:underline"
                      >
                        {section}
                      </Link>
                    ))}
                  </nav>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      </Section>
    </>
  )
}
