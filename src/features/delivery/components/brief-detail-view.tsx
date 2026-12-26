import type { ReactNode } from 'react'
import Link from 'next/link'
import type {
  Brief,
  BriefRevision,
  Execution,
  ExecutionReportSummary,
  PhaseNote,
  Run,
  Verification,
} from '@876/projects/contracts'
import { Markdown } from '@/components/ui/components/markdown'
import { Badge } from '@/design-system/primitives/badge'
import type { StatusTone } from '@/features/projects/status-tones'
import { formatDate } from '@/features/projects/format-date'
import { BriefSizeBadge } from '../brief-size-badge'
import { runLabel } from '../lib/run-label'
import { BriefRevisionDiff } from './brief-revision-diff'
import { ExecutionAttribution } from './execution-attribution'

import type { BriefDetailSectionErrors } from '../lib/load-brief-detail'
import { SectionHeader } from '@/components/patterns/section'
import { Card } from '@/design-system/data/card'
import { cn } from '@/lib/utils'

export type BriefDetailViewProps = {
  brief: Brief
  run: Run | null
  revisions: BriefRevision[]
  notes: PhaseNote[]
  executions: Execution[]
  reports: ExecutionReportSummary[]
  checks?: Verification[]
  sectionErrors?: BriefDetailSectionErrors
  /** Names the session that wrote the Brief. */
  author?: ReactNode
  /** The usage panel. */
  usage?: ReactNode
}

function briefStatusTone(status: string): StatusTone {
  if (status === 'completed') return 'positive'
  if (status === 'failed') return 'negative'
  if (status === 'running' || status === 'dispatched') return 'info'
  if (status === 'ready') return 'warning'
  return 'neutral'
}

const NOTE_KIND_LABELS: Record<string, string> = {
  continuation: 'Continuation',
  blocker: 'Blocker',
  checkpoint: 'Checkpoint',
  review: 'Review',
  clarification: 'Clarification',
  'scope-change': 'Scope change',
  progress: 'Progress',
}

export function BriefDetailView({
  brief,
  run,
  revisions,
  notes,
  executions,
  reports,
  checks = [],
  sectionErrors,
  author,
  usage,
}: BriefDetailViewProps) {
  const revisionById = new Map(revisions.map((rev) => [rev.id, rev]))
  const attemptsByRevisionId: Record<string, number[]> = {}
  const orderedExecutions = [...executions].sort(
    (a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)
  )
  orderedExecutions.forEach((execution, index) => {
    if (!execution.briefRevisionId) return
    const list = attemptsByRevisionId[execution.briefRevisionId] ?? []
    list.push(index + 1)
    attemptsByRevisionId[execution.briefRevisionId] = list
  })

  return (
    <div className="flex flex-col gap-8">
      <section aria-label="Overview" className="flex flex-col gap-3">
        <SectionHeader title="Overview" />
        <Card className="flex flex-col gap-4 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="border-line text-fg-muted rounded-full border px-2 py-0.5 text-[0.6875rem] font-medium uppercase">
                {brief.kind}
              </span>
              <BriefSizeBadge size={brief.size} />
              <span className="border-line text-fg rounded-control border px-1.5 py-0.5 font-mono text-xs font-medium">
                r{brief.currentRevision ?? 1}
              </span>
              <h2 className="text-fg text-base font-semibold break-words">
                {brief.title}
              </h2>
            </div>
            <Badge tone={briefStatusTone(brief.status)}>{brief.status}</Badge>
          </div>

          <div className="text-fg-muted text-caption flex flex-wrap gap-x-4 gap-y-1">
            <span>Key: {brief.key}</span>
            {run ? (
              <Link
                href={`/runs/${encodeURIComponent(run.id)}`}
                className="text-fg underline underline-offset-4"
              >
                {runLabel({ number: run.number, title: run.title })}
              </Link>
            ) : null}
            {author}
            <span>Updated {formatDate(brief.updatedAt)}</span>
          </div>

          {brief.objective ? (
            <p className="text-fg text-small">
              <span className="text-fg-muted font-medium">Objective: </span>
              {brief.objective}
            </p>
          ) : null}

          {brief.scopePaths.length > 0 || brief.forbiddenPaths.length > 0 ? (
            <div className="flex flex-col gap-1.5 text-xs">
              {brief.scopePaths.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-fg-muted font-medium">Scope:</span>
                  {brief.scopePaths.map((path) => (
                    <code
                      key={path}
                      className="bg-surface-subtle rounded px-1.5 py-0.5"
                    >
                      {path}
                    </code>
                  ))}
                </div>
              ) : null}
              {brief.forbiddenPaths.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-fg-muted font-medium">Forbidden:</span>
                  {brief.forbiddenPaths.map((path) => (
                    <code
                      key={path}
                      className="bg-surface-subtle text-bad rounded px-1.5 py-0.5"
                    >
                      {path}
                    </code>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="border-line border-t pt-4">
            <Markdown content={brief.bodyMarkdown} />
          </div>
        </Card>
      </section>

      {usage}

      <section
        id="revisions"
        aria-label="Revisions"
        className="flex flex-col gap-3"
      >
        <SectionHeader title="Revisions" />
        <BriefRevisionDiff
          revisions={revisions}
          attemptsByRevisionId={attemptsByRevisionId}
          loadError={sectionErrors?.revisions}
        />
      </section>

      <section id="notes" aria-label="Notes" className="flex flex-col gap-3">
        <SectionHeader title="Notes" />
        {sectionErrors?.notes ? (
          <Card className="p-4">
            <p role="alert" className="text-bad text-small">
              {sectionErrors.notes}
            </p>
          </Card>
        ) : notes.length === 0 ? (
          <Card className="p-4">
            <p className="text-fg-muted text-small">No notes recorded.</p>
          </Card>
        ) : (
          <ul aria-label="Brief notes" className="flex flex-col gap-3">
            {notes.map((note) => (
              <li key={note.id}>
                <Card
                  className={
                    note.kind === 'blocker' && !note.resolvedAt
                      ? 'border-bad flex flex-col gap-2 border-2 p-4'
                      : 'flex flex-col gap-2 p-4'
                  }
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-fg text-caption font-medium">
                        {NOTE_KIND_LABELS[note.kind] ?? note.kind}
                      </span>
                      {note.briefRevision ? (
                        <span className="border-line text-fg-muted rounded-control border px-1.5 py-0.5 font-mono text-xs">
                          r{note.briefRevision}
                        </span>
                      ) : null}
                      {note.kind === 'blocker' ? (
                        <Badge tone={note.resolvedAt ? 'positive' : 'negative'}>
                          {note.resolvedAt ? 'Resolved' : 'Unresolved'}
                        </Badge>
                      ) : null}
                    </div>
                    <span className="text-fg-muted text-caption">
                      {formatDate(note.createdAt)}
                    </span>
                  </div>
                  <div className="text-small text-fg">
                    <Markdown content={note.bodyMarkdown} />
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section
        id="attempts"
        aria-label="Attempts and reports"
        className="flex flex-col gap-3"
      >
        <SectionHeader title="Attempts and reports" />
        {sectionErrors?.reports ? (
          <Card className="p-4">
            <p role="alert" className="text-bad text-small">
              {sectionErrors.reports}
            </p>
          </Card>
        ) : null}
        {sectionErrors?.executions ? (
          <Card className="p-4">
            <p role="alert" className="text-bad text-small">
              {sectionErrors.executions}
            </p>
          </Card>
        ) : orderedExecutions.length === 0 ? (
          <Card className="p-4">
            <p className="text-fg-muted text-small">No attempts recorded.</p>
          </Card>
        ) : (
          <ol aria-label="Brief attempts" className="flex flex-col gap-3">
            {orderedExecutions.map((execution, index) => {
              const pinnedRev =
                execution.briefRevision ??
                (execution.briefRevisionId
                  ? (revisionById.get(execution.briefRevisionId)?.revision ??
                    null)
                  : null)
              const executionReports = reports.filter(
                (report) => report.executionId === execution.id
              )
              return (
                <li key={execution.id}>
                  <Card className="flex flex-col gap-3 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-fg text-small font-medium">
                          Attempt #{index + 1}
                        </span>
                        {pinnedRev ? (
                          <span className="border-line text-fg rounded-control border px-1.5 py-0.5 font-mono text-xs">
                            r{pinnedRev}
                          </span>
                        ) : null}
                        <Link
                          href={`/runs/executions/${encodeURIComponent(execution.id)}`}
                          className="text-small underline underline-offset-4"
                        >
                          {execution.id}
                        </Link>
                      </div>
                      <Badge tone={briefStatusTone(execution.status)}>
                        {execution.status}
                      </Badge>
                    </div>

                    <ExecutionAttribution execution={execution} />

                    {execution.continuationNote ? (
                      <p className="text-fg-muted text-small">
                        <span className="text-fg font-medium">
                          Continuation:{' '}
                        </span>
                        {execution.continuationNote}
                      </p>
                    ) : null}

                    {executionReports.length > 0 ? (
                      <div className="border-line flex flex-col gap-2 border-t pt-3">
                        {executionReports.map((report) => (
                          <div key={report.id} className="flex flex-col gap-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <Link
                                href={`/reports/runs/${encodeURIComponent(report.id)}`}
                                className="text-small font-medium underline underline-offset-4"
                              >
                                {report.title}
                              </Link>
                              <span className="text-fg-muted text-caption">
                                {report.kind === 'recovery'
                                  ? 'recovery (synthetic)'
                                  : report.kind}{' '}
                                · {report.status}
                                {report.result ? ` · ${report.result}` : ''}
                              </span>
                            </div>
                            {report.summary ? (
                              <p className="text-small text-fg-muted">
                                {report.summary}
                              </p>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </Card>
                </li>
              )
            })}
          </ol>
        )}

        {sectionErrors?.checks ? (
          <Card className="p-4">
            <p role="alert" className="text-bad text-small">
              {sectionErrors.checks}
            </p>
          </Card>
        ) : null}
        {checks.length > 0 ? (
          <Card className="flex flex-col gap-2 p-4">
            <h3 className="text-fg text-small font-medium">Checks</h3>
            <ul className="divide-line text-small flex flex-col divide-y">
              {checks.map((check) => (
                <li
                  key={check.id}
                  className="flex flex-wrap items-baseline justify-between gap-2 py-2 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <span className="text-fg font-medium">{check.name}</span>
                    {check.summary ? (
                      <span className="text-fg-muted"> — {check.summary}</span>
                    ) : null}
                  </div>
                  <Badge
                    tone={briefStatusTone(
                      check.status === 'passed' ? 'completed' : check.status
                    )}
                  >
                    {check.status}
                  </Badge>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
      </section>
    </div>
  )
}
