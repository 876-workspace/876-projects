import { Suspense } from 'react'
import { MapIcon } from '@/components/ui/icons'
import { nowUnixSeconds } from '@876/projects/shared/core/lib/timestamps'
import { loadMemberLabels } from '@/features/projects/member-labels'
import type {
  DeliveryRunDetail,
  DeliveryRunQuery,
  DeliveryRunSources,
} from '@/types/delivery-run-detail'
import { startDeliveryRun } from '../lib/load-run-detail.js'
import { LinkedDocumentsData } from './linked-documents-data.js'
import { AuthorizationEvidenceData } from './authorization-evidence-data.js'
import {
  DELIVERY_RUN_SECTIONS,
  RunTabs,
  resolveRunSection,
  RunOverviewPanel,
  RunPlanPanel,
  RunStepsPanel,
  RunTasksPanel,
  RunOrchestrationPanel,
  RunReportsPanel,
  RunDecisionsPanel,
  RunVerificationPanel,
  RunDevelopmentPanel,
  RunActivityPanel,
} from './run-detail-panels.js'
import { RunTranscriptsPanel } from './run-transcripts-panel.js'
import { RunRuntimeData } from './run-runtime-data.js'
import { RunFinalization, RetryIssueLifecycle } from './run-finalization.js'
import { RunBriefTimeline } from './run-brief-timeline.js'
import { loadRunReviews } from '@/features/reviews/load-review-data'
import { Callout } from '@/design-system/data/callout'
import { buttonVariants } from '@/design-system/primitives/button'
import { Skeleton } from '@/design-system/data/skeleton'
import Link from 'next/link'

async function RunPanelData({
  orgId,
  section,
  sources,
  run,
  query,
  now,
  canViewDocs,
  canViewTranscripts,
  canDownloadArchives,
  canMaintainDocs,
}: {
  orgId: string
  section: string
  sources: DeliveryRunSources
  run: DeliveryRunDetail['run']
  query: DeliveryRunQuery
  now: number
  canViewDocs: boolean
  canViewTranscripts: boolean
  canDownloadArchives: boolean
  canMaintainDocs: boolean
}) {
  switch (section) {
    case 'overview': {
      const [
        issue,
        project,
        executions,
        checks,
        criteria,
        reports,
        tracking,
        members,
      ] = await Promise.all([
        sources.issue,
        sources.project,
        sources.executions,
        sources.checks,
        sources.criteria,
        sources.reports,
        sources.trackingContext,
        loadMemberLabels(orgId),
      ])
      return (
        <RunOverviewPanel
          detail={{
            run,
            issue,
            project,
            executions,
            checks,
            criteria,
            reports,
          }}
          trackingHealth={
            tracking && !tracking.error ? tracking.data.trackingHealth : null
          }
          now={now}
          userLabels={members.labels}
        />
      )
    }
    case 'plan': {
      const [plan] = await Promise.all([sources.plan])
      return (
        <div className="flex flex-col gap-4">
          <RunPlanPanel detail={{ run, plan }} query={query} />
          {canViewDocs ? (
            <Suspense
              fallback={
                <p role="status" className="text-fg-muted text-small">
                  Loading linked documents…
                </p>
              }
            >
              <LinkedDocumentsData
                orgId={orgId}
                projectId={run.projectId}
                runId={run.id}
              />
            </Suspense>
          ) : null}
        </div>
      )
    }
    case 'steps': {
      const [steps] = await Promise.all([sources.steps])
      return <RunStepsPanel detail={{ steps }} />
    }
    case 'tasks': {
      const [tasks, executions] = await Promise.all([
        sources.tasks,
        sources.executions,
      ])
      const sessionIds = [
        ...new Set([
          ...(run.harnessSessionId ? [run.harnessSessionId] : []),
          ...(executions.data?.data.flatMap((execution) =>
            execution.harnessSessionId ? [execution.harnessSessionId] : []
          ) ?? []),
        ]),
      ]
      return (
        <>
          <RunTasksPanel detail={{ tasks }} />
          <Suspense
            fallback={<p role="status">Loading agent checklist…</p>}
          ></Suspense>
          <Suspense
            fallback={<p role="status">Loading authorization evidence…</p>}
          >
            <AuthorizationEvidenceData
              orgId={orgId}
              issueId={run.issueId}
              sessionIds={sessionIds}
            />
          </Suspense>
        </>
      )
    }
    case 'orchestration': {
      const [executions, reports, checks] = await Promise.all([
        sources.executions,
        sources.reports,
        sources.checks,
      ])
      return (
        <RunOrchestrationPanel
          detail={{ executions, reports, checks }}
          now={now}
          query={query}
        />
      )
    }
    case 'briefs': {
      const [briefs, executions, reports] = await Promise.all([
        sources.briefs,
        sources.executions,
        sources.reports,
      ])
      const failure = briefs.error ?? executions.error ?? reports.error
      if (failure)
        return (
          <Callout
            tone="negative"
            role="alert"
            label="Brief timeline could not be loaded"
          >
            {failure.message}
          </Callout>
        )
      const [taskList, review] = await Promise.all([
        sources.tasks,
        loadRunReviews(
          orgId,
          run.id,
          executions.data!.data.map((execution) => execution.id)
        ),
      ])
      return (
        <>
          {review.error ? (
            <Callout tone="negative" role="alert" label="Reviews unavailable">
              {review.error.message}
            </Callout>
          ) : null}
          <RunBriefTimeline
            briefs={briefs.data!.data}
            executions={executions.data!.data}
            reports={reports.data!.data}
            reviews={review.error ? null : review.reviews}
            findings={review.findings}
            tasks={taskList.data?.data ?? []}
            canPromote={canMaintainDocs}
          />
        </>
      )
    }
    case 'reports': {
      const [reports] = await Promise.all([sources.reports])
      return <RunReportsPanel detail={{ run, reports }} query={query} />
    }
    case 'decisions': {
      const [decisions] = await Promise.all([sources.decisions])
      return <RunDecisionsPanel detail={{ decisions }} />
    }
    case 'verification': {
      const [checks, criteria] = await Promise.all([
        sources.checks,
        sources.criteria,
      ])
      return <RunVerificationPanel detail={{ checks, criteria }} />
    }
    case 'development': {
      const [development, executions, checks] = await Promise.all([
        sources.development,
        sources.executions,
        sources.checks,
      ])
      return (
        <RunDevelopmentPanel
          detail={{ run, development, executions, checks }}
        />
      )
    }
    case 'activity': {
      const [activity, executions] = await Promise.all([
        sources.activity,
        sources.executions,
      ])
      return (
        <RunActivityPanel
          detail={{ run, activity, executions }}
          query={query}
        />
      )
    }
    case 'runtime': {
      return (
        <RunRuntimeData
          orgId={orgId}
          runId={run.id}
          runSectionQuery={{ runtimeExecution: query.runtimeExecution }}
        />
      )
    }
    case 'transcripts': {
      if (!canViewTranscripts)
        return (
          <p className="text-fg-muted text-small">
            Your role does not allow transcript archive access.
          </p>
        )
      const [transcripts, traces, capturePolicy] = await Promise.all([
        sources.transcripts,
        sources.traces,
        sources.capturePolicy,
      ])
      const executions = await sources.executions
      return (
        <RunTranscriptsPanel
          runId={run.id}
          transcripts={transcripts}
          traces={traces}
          capturePolicy={capturePolicy}
          canDownloadArchives={canDownloadArchives}
          executions={executions.data?.data ?? []}
        />
      )
    }
    default:
      return null
  }
}

export async function RunDetailData({
  orgId,
  canFinalize = false,
  params,
  searchParams,
  canViewDocs = false,
  canMaintainDocs = false,
  canViewTranscripts = false,
  canDownloadArchives = false,
}: {
  orgId: string
  canFinalize?: boolean
  params: Promise<{ runId: string }>
  searchParams: Promise<DeliveryRunQuery>
  canViewDocs?: boolean
  canMaintainDocs?: boolean
  canViewTranscripts?: boolean
  canDownloadArchives?: boolean
}) {
  const [{ runId }, query] = await Promise.all([params, searchParams])
  const sources = startDeliveryRun(
    orgId,
    runId,
    query,
    canViewTranscripts && query.section === 'transcripts'
  )
  const result = await sources.run
  if (result.error)
    return (
      <Callout tone="negative" role="alert" label="Run could not be loaded">
        {result.error.message}
      </Callout>
    )
  const now = nowUnixSeconds()
  const finalizationTasks = canFinalize ? await sources.tasks : null
  const activeSection = resolveRunSection(query, canViewTranscripts)
  const activeLabel =
    DELIVERY_RUN_SECTIONS.find(
      (label) => label.toLowerCase() === activeSection
    ) ?? 'Overview'
  const docsAttention =
    result.data.docsStatus === 'needs-attention' ||
    result.data.docsStatus === 'failing'
  return (
    <>
      {canFinalize &&
      !result.data.issueLifecycleResolution &&
      result.data.finalization?.issueLifecycle === 'blocked' ? (
        <RetryIssueLifecycle
          runId={result.data.id}
          reason={result.data.finalization.issueLifecycleReason}
        />
      ) : null}
      {canFinalize &&
      !['completed', 'failed', 'canceled'].includes(result.data.status) ? (
        <RunFinalization
          runId={result.data.id}
          tasks={
            finalizationTasks && !finalizationTasks.error
              ? finalizationTasks.data.data
                  .filter(
                    (task) =>
                      task.taskClass !== 'system' &&
                      !['completed', 'canceled'].includes(
                        task.runAttempt?.status ?? task.status
                      )
                  )
                  .map((task) => ({ id: task.id, title: task.title }))
              : []
          }
        />
      ) : null}
      {canViewDocs ? (
        <div className="mb-4 flex justify-end">
          <Link
            href={`/projects/${encodeURIComponent(result.data.projectId)}/change-tours/${encodeURIComponent(result.data.issueId)}?run=${encodeURIComponent(result.data.id)}`}
            className={buttonVariants({ variant: 'ghost' })}
          >
            <MapIcon aria-hidden="true" />
            View Change Tour
          </Link>
        </div>
      ) : null}
      {canViewDocs && docsAttention ? (
        <div className="mb-4">
          <Callout
            tone="warning"
            role="status"
            label={
              result.data.docsStatus === 'failing'
                ? 'Docs obligations are failing'
                : 'Docs needs attention'
            }
          >
            {canMaintainDocs ? (
              <a
                href={`/projects/${encodeURIComponent(result.data.projectId)}/docs/maintain`}
                className="underline underline-offset-4"
              >
                Open Docs Maintain to resolve open obligations.
              </a>
            ) : (
              'Documentation obligations are unresolved for this Run.'
            )}
          </Callout>
        </div>
      ) : null}
      <RunTabs
        runId={result.data.id}
        query={query}
        canViewTranscripts={canViewTranscripts}
      >
        <section aria-label={activeLabel}>
          <Suspense
            fallback={
              <div role="status" aria-label={`Loading ${activeLabel}`}>
                <Skeleton className="h-52" />
              </div>
            }
          >
            <RunPanelData
              orgId={orgId}
              section={activeSection}
              sources={sources}
              run={result.data}
              query={query}
              now={now}
              canViewDocs={canViewDocs}
              canViewTranscripts={canViewTranscripts}
              canDownloadArchives={canDownloadArchives}
              canMaintainDocs={canMaintainDocs}
            />
          </Suspense>
        </section>
      </RunTabs>
    </>
  )
}
