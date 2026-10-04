'use client'

import { useEffect, useId, useState } from 'react'
import Link from 'next/link'
import type { AgentExecutionReport } from '@876/projects/contracts'
import { AppError, type AppErrorValue } from '@876/ui/app-error'
import { Markdown } from '@876/ui/markdown'
import { NativeSelect } from '@876/ui/native-select'
import { deliveryClient } from '@/lib/client/delivery'
import type { DeliveryBriefLane } from '@/types/delivery-workspace'
import { DeliveryAuthor } from './delivery-author'
import { ExecutionAttribution } from './execution-attribution'
import { ExecutionIdentityStack } from './execution-identity-stack'
import { VerificationSummary } from './run-summary'

function ReportReader({ reportId }: { reportId: string }) {
  const [report, setReport] = useState<AgentExecutionReport | null>(null)
  const [error, setError] = useState<AppErrorValue | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    deliveryClient.report(reportId, controller.signal).then((result) => {
      if (!controller.signal.aborted) {
        setReport(result.data)
        setError(result.error)
      }
    })

    return () => controller.abort()
  }, [reportId])
  if (error)
    return (
      <AppError title="Report unavailable" error={error} variant="banner" />
    )
  if (!report)
    return (
      <p role="status" className="text-muted-foreground text-sm">
        Loading report…
      </p>
    )
  return <Markdown content={report.bodyMarkdown} minimumHeadingLevel={4} />
}
function BriefLane({ lane }: { lane: DeliveryBriefLane }) {
  const [open, setOpen] = useState(false)
  const [attempt, setAttempt] = useState(lane.executions.length - 1)
  const [selectedReport, setSelectedReport] = useState<string | null>(null)
  const panelId = useId()
  const current = lane.executions[attempt]
  const report =
    current?.reports.find((item) => item.id === selectedReport) ??
    current?.latestReport
  const brief = lane.brief
  return (
    <article className="@container min-w-0 border-b py-4 last:border-b-0">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(!open)}
        className="hover:bg-muted/40 focus-visible:outline-primary flex w-full flex-wrap items-center gap-3 rounded-sm py-2 text-left focus-visible:outline focus-visible:outline-2"
      >
        <span className="text-muted-foreground font-mono text-xs">
          {String(brief.position + 1).padStart(2, '0')}
        </span>
        <span className="min-w-0 flex-1 text-sm font-medium">
          {brief.title}
        </span>
        <span className="text-muted-foreground text-xs">
          {brief.status} · {current?.execution.status ?? 'Not dispatched'} ·{' '}
          {report
            ? `${report.status} / ${report.outcome ?? 'Outcome unknown'}`
            : 'No report yet'}
        </span>
        <span aria-hidden="true">{open ? '−' : '+'}</span>
      </button>
      <div className="text-muted-foreground mt-1 flex flex-wrap items-center gap-3 text-xs">
        <ExecutionIdentityStack
          executions={lane.executions.map((item) => item.execution)}
        />
        <VerificationSummary
          checks={[...lane.checks, ...(current?.checks ?? [])]}
        />
      </div>
      {open ? (
        <div id={panelId} className="mt-4 space-y-4">
          {lane.executions.length > 1 ? (
            <label className="flex items-center gap-2 text-sm">
              Execution attempt
              <NativeSelect
                value={String(attempt)}
                onChange={(event) => {
                  setAttempt(Number(event.target.value))
                  setSelectedReport(null)
                }}
              >
                {lane.executions.map((item, index) => (
                  <option key={item.execution.id} value={index}>
                    Attempt {index + 1} · {item.execution.status}
                  </option>
                ))}
              </NativeSelect>
            </label>
          ) : null}
          {current ? (
            <div className="border-y py-3">
              <h3 className="mb-2 text-sm font-semibold">
                Execution · Attempt {attempt + 1}
              </h3>
              <ExecutionAttribution execution={current.execution} />
              <p className="text-muted-foreground mt-2 text-xs">
                {current.execution.status} ·{' '}
                {current.execution.accepted ? 'Accepted' : 'Not accepted'}
                {current.execution.startedAt !== null &&
                current.execution.finishedAt !== null
                  ? ` · ${Math.max(0, current.execution.finishedAt - current.execution.startedAt)}s`
                  : ''}
              </p>
              <Link
                href={`/delivery/executions/${current.execution.id}`}
                className="text-primary mt-1 inline-block text-xs hover:underline"
              >
                Open execution audit view
              </Link>
            </div>
          ) : (
            <p className="text-muted-foreground text-sm">
              Brief not dispatched.
            </p>
          )}
          <div className="grid min-w-0 grid-cols-1 gap-5 @min-[640px]:grid-cols-2">
            <section className="min-w-0 rounded-md border p-4">
              <h3 className="mb-3 text-sm font-semibold">
                Brief · {brief.key}
              </h3>
              <div className="text-muted-foreground mb-3 text-xs">
                Written by{' '}
                <DeliveryAuthor
                  execution={lane.authorExecution}
                  executionId={brief.authoredByExecutionId}
                  userId={brief.authoredByUserId}
                />
              </div>
              <Markdown content={brief.bodyMarkdown} minimumHeadingLevel={4} />
              <dl className="mt-4 space-y-2 text-xs">
                <div>
                  <dt className="font-medium">Scope</dt>
                  <dd className="break-words">
                    {brief.scopePaths.join(', ') || 'Not recorded'}
                  </dd>
                </div>
                <div>
                  <dt className="font-medium">Forbidden paths</dt>
                  <dd className="break-words">
                    {brief.forbiddenPaths.join(', ') || 'None recorded'}
                  </dd>
                </div>
                <div>
                  <dt className="font-medium">Recommended capability</dt>
                  <dd>{brief.recommendedCapability ?? 'Not recorded'}</dd>
                </div>
              </dl>
            </section>
            <section className="min-w-0 rounded-md border p-4">
              <h3 className="mb-3 text-sm font-semibold">Report</h3>
              {report ? (
                <>
                  {current && current.reports.length > 1 ? (
                    <label className="mb-3 block text-xs">
                      Report history
                      <NativeSelect
                        value={report.id}
                        onChange={(event) =>
                          setSelectedReport(event.target.value)
                        }
                      >
                        {current.reports.map((item) => (
                          <option key={item.id} value={item.id}>
                            #{item.sequence} · {item.status} ·{' '}
                            {item.outcome ?? 'Unknown'}
                          </option>
                        ))}
                      </NativeSelect>
                    </label>
                  ) : null}
                  <p className="font-medium">{report.title}</p>
                  <p className="text-muted-foreground text-xs">
                    {report.kind} · {report.status} ·{' '}
                    {report.outcome ?? 'Outcome unknown'}
                  </p>
                  <p className="my-3 text-sm">{report.summary}</p>
                  <ReportReader key={report.id} reportId={report.id} />
                  <Link
                    href={`/reports/delivery/${report.id}`}
                    className="text-primary mt-3 inline-block text-xs hover:underline"
                  >
                    Open report audit view
                  </Link>
                </>
              ) : (
                <p className="text-muted-foreground text-sm">No report yet.</p>
              )}
            </section>
          </div>
        </div>
      ) : null}
    </article>
  )
}
export function DeliveryBriefList({
  lanes,
}: {
  lanes: readonly DeliveryBriefLane[]
}) {
  return lanes.length ? (
    <div>
      {lanes.map((lane) => (
        <BriefLane key={lane.brief.id} lane={lane} />
      ))}
    </div>
  ) : (
    <p className="text-muted-foreground text-sm">No briefs recorded.</p>
  )
}
