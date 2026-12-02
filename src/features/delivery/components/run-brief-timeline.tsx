import Link from 'next/link'
import type {
  Brief,
  Execution,
  ExecutionReportSummary,
  RunTask,
} from '@876/projects/contracts'
import { Markdown } from '@/components/ui/components/markdown'
import { BriefSizeBadge } from '../brief-size-badge.js'
import { ExecutionAttribution } from './execution-attribution.js'
import { PromoteReport } from './promote-report.js'
import type { ExecutionReview, ReviewFinding } from '@876/projects/reviews'
import {
  BriefAttempts,
  BriefCorrections,
} from '@/features/reviews/brief-review'
import { Card, CardContent } from '@/design-system/data/card'

export function RunBriefTimeline({
  briefs,
  executions,
  reports,
  reviews,
  findings,
  tasks,
  canPromote = false,
}: {
  briefs: Brief[]
  executions: Execution[]
  reports: ExecutionReportSummary[]
  /** Null when reviews could not be loaded: attempts then say "Review unavailable". */
  reviews: ExecutionReview[] | null
  findings: ReviewFinding[]
  tasks: RunTask[]
  canPromote?: boolean
}) {
  if (briefs.length === 0)
    return <p className="text-fg-muted text-small">No briefs recorded.</p>
  return (
    <ol
      aria-label="Brief timeline"
      className="border-line flex flex-col gap-4 border-l pl-4"
    >
      {[...briefs]
        .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
        .map((brief) => (
          <li key={brief.id}>
            <Card>
              <CardContent>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="border-line text-fg-muted rounded-full border px-2 py-0.5 text-[0.6875rem] font-medium uppercase">
                    {brief.kind}
                  </span>
                  <BriefSizeBadge size={brief.size} />
                  <span className="border-line text-fg-muted rounded-control border px-1.5 py-0.5 font-mono text-[0.6875rem]">
                    r{brief.currentRevision ?? 1}
                  </span>
                  <h3 className="text-fg text-small font-medium">
                    <Link
                      href={`/runs/briefs/${encodeURIComponent(brief.id)}`}
                      className="underline-offset-4 hover:underline"
                    >
                      {brief.title}
                    </Link>
                  </h3>
                  <span className="text-fg-muted text-caption">
                    {brief.status}
                  </span>
                </div>
                <details className="mt-2">
                  <summary className="text-small cursor-pointer">Brief</summary>
                  <Markdown content={brief.bodyMarkdown} />
                </details>
                <BriefAttempts
                  executions={executions.filter(
                    (execution) => execution.briefId === brief.id
                  )}
                  reviews={reviews}
                />
                <BriefCorrections
                  briefId={brief.id}
                  tasks={tasks}
                  findings={findings}
                />
                {executions
                  .filter((execution) => execution.briefId === brief.id)
                  .map((execution) => (
                    <div
                      key={execution.id}
                      className="border-line mt-3 border-t pt-3"
                    >
                      <Link
                        className="text-small underline underline-offset-4"
                        href={`/runs/executions/${encodeURIComponent(execution.id)}`}
                      >
                        Execution · {execution.status}
                      </Link>
                      <ExecutionAttribution execution={execution} />
                      {reports
                        .filter((report) => report.executionId === execution.id)
                        .map((report) => (
                          <div key={report.id} className="mt-3 space-y-2">
                            <Link
                              className="text-small font-medium underline underline-offset-4"
                              href={`/reports/runs/${encodeURIComponent(report.id)}`}
                            >
                              {report.title}
                            </Link>
                            <p className="text-fg-muted text-caption">
                              {report.kind} · {report.status} ·{' '}
                              {report.verifiedSourceCount ?? 0} verified ·{' '}
                              {report.unverifiedSourceCount ?? 0} unverified
                              {report.sourcing === 'unsourced'
                                ? ' · unsourced'
                                : ''}
                            </p>
                            <p className="text-small">{report.summary}</p>
                            {canPromote &&
                            report.status === 'final' &&
                            ['research', 'design'].includes(report.kind) ? (
                              <PromoteReport
                                reportId={report.id}
                                projectId={report.projectId}
                              />
                            ) : null}
                          </div>
                        ))}
                    </div>
                  ))}
              </CardContent>
            </Card>
          </li>
        ))}
    </ol>
  )
}
