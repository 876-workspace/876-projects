import type { ReactNode } from 'react'
import Link from 'next/link'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { projects } from '@/lib/clients/projects'
import { FindingContextProvider } from './finding-context'
import { findingLabel } from './review-labels'

/**
 * Wraps a report body so `[[finding:F01]]` resolves inside its Execution, and
 * shows who corrected what when the report is corrective. The kind comes from
 * the API (`reviews.reports.work`), never from the report text.
 */
export async function ReportReviewContext({
  orgId,
  reportId,
  executionId,
  children,
}: {
  orgId: string
  reportId: string
  executionId: string | null
  children: ReactNode
}) {
  const [work, own] = await Promise.all([
    projects.reviews.reports.work(orgId, reportId),
    executionId
      ? projects.reviews.findings.list(orgId, { execution: executionId })
      : null,
  ])
  const context = (
    <FindingContextProvider
      value={{ findings: own?.data ?? [], canRead: Boolean(own && !own.error) }}
    >
      {children}
    </FindingContextProvider>
  )
  if (work.error || work.data.work !== 'corrective') return context
  const { data } = work
  const sourceId = data.sourceExecutionIds[0] ?? null
  const [task, source, addressed] = await Promise.all([
    data.correctionTaskId
      ? projects.delivery.tasks.retrieve(orgId, data.correctionTaskId)
      : null,
    sourceId ? projects.delivery.executions.retrieve(orgId, sourceId) : null,
    Promise.all(
      data.findingIds.map((id) => projects.reviews.findings.retrieve(orgId, id))
    ),
  ])
  const corrected = addressed.flatMap((result) => result.data ?? [])
  return (
    <>
      <section aria-label="Corrective report" className="flex flex-col gap-1">
        <h2 className="text-small font-medium">
          Corrective report for{' '}
          {task?.data?.key ?? task?.data?.title ?? 'Correction'}
        </h2>
        {corrected.length > 0 ? (
          <p className="text-small">
            Findings addressed:{' '}
            {corrected
              .map((f) => `${findingLabel(f.position)} ${f.title}`)
              .join(', ')}
          </p>
        ) : null}
        {sourceId ? (
          <p className="text-small">
            Source Execution:{' '}
            <Link
              className="underline underline-offset-4"
              href={`/runs/executions/${encodeURIComponent(sourceId)}`}
            >
              {source?.data?.canonicalModelKey ??
                source?.data?.rawModelIdentifier ??
                sourceId}
            </Link>
          </p>
        ) : null}
        <p className="text-small">
          Correcting model: {data.model.modelKey ?? 'Not recorded'} · harness:{' '}
          {data.model.harnessKey ?? 'Not recorded'} · effort:{' '}
          {data.model.reasoningEffort ?? 'Not recorded'}
        </p>
        {task?.error ? (
          <ProjectsNotice
            title="Correction unavailable"
            description={task.error.message}
          />
        ) : null}
      </section>
      {context}
    </>
  )
}
