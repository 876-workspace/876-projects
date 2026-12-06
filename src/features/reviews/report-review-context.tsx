import type { ReactNode } from 'react'
import Link from 'next/link'
import { projects } from '@/lib/clients/projects'
import { ModelName } from '@/ai/catalog/model-name'
import { FindingContextProvider } from './finding-context'
import { Callout } from '@/design-system/data/callout'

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
            {corrected.map((f) => `${f.label} ${f.title}`).join(', ')}
          </p>
        ) : null}
        {sourceId ? (
          <p className="text-small flex flex-wrap items-center gap-1.5">
            <span>Source Execution:</span>
            {source?.data?.canonicalModelKey ||
            source?.data?.rawModelIdentifier ? (
              <ModelName
                modelKey={source.data.canonicalModelKey ?? null}
                rawModelIdentifier={source.data.rawModelIdentifier}
                showEffort={false}
                size={14}
              />
            ) : null}
            <Link
              className="underline underline-offset-4"
              href={`/runs/executions/${encodeURIComponent(sourceId)}`}
            >
              {sourceId}
            </Link>
          </p>
        ) : null}
        <p className="text-small flex flex-wrap items-center gap-1.5">
          <span>Correcting model:</span>
          {data.model.modelKey ? (
            <ModelName
              modelKey={data.model.modelKey}
              effort={data.model.reasoningEffort}
              showEffort={false}
              size={14}
            />
          ) : (
            <span>Not recorded</span>
          )}
          <span>
            · harness: {data.model.harnessKey ?? 'Not recorded'} · effort:{' '}
            {data.model.reasoningEffort ?? 'Not recorded'}
          </span>
        </p>
        {task?.error ? (
          <Callout tone="negative" role="alert" label="Correction unavailable">
            {task.error.message}
          </Callout>
        ) : null}
      </section>
      {context}
    </>
  )
}
