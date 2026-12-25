import { Suspense } from 'react'
import Link from 'next/link'
import { MapIcon } from '@/components/ui/icons'
import { nowUnixSeconds } from '@876/projects/shared/core/lib/timestamps'
import { loadMemberLabels } from '@/features/projects/member-labels'
import type {
  DeliveryRunDetail,
  DeliveryRunQuery,
  DeliveryRunSources,
} from '@/types/delivery-run-detail'
import { startDeliveryRun } from '../lib/load-run-detail.js'
import { runLabel } from '../lib/run-label'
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
import { RecordExternalWork } from './record-external-work.js'
import { TimelineHeader } from './timeline/timeline-header.js'
import { summarizeUsageTotals } from './timeline/timeline-model.js'
import { loadRunReviews } from '@/features/reviews/load-review-data'
import { Callout } from '@/design-system/data/callout'
import { Badge } from '@/design-system/primitives/badge'
import { buttonVariants } from '@/design-system/primitives/button'
import { Skeleton } from '@/design-system/data/skeleton'
import { Spinner } from '@/components/ui/components/spinner'

async function RunPanelData({
  orgId,
  section,
  sources,
  run,
  query,
  now,
  canFinalize,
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
  canFinalize: boolean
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
        steps,
        tasks,
        briefs,
        decisions,
        checks,
        criteria,
        reports,
        tracking,
        taskRollups,
        usageSummary,
        members,
      ] = await Promise.all([
        sources.issue,
        sources.project,
        sources.executions,
        sources.steps,
        sources.tasks,
        sources.briefs,
        sources.decisions,
        sources.checks,
        sources.criteria,
        sources.reports,
        sources.trackingContext,
        sources.taskRollups,
        sources.usageSummary,
        loadMemberLabels(orgId),
      ])
      return (
        <RunOverviewPanel
          detail={{
            run,
            issue,
            project,
            executions,
            steps,
            tasks,
            briefs,
            decisions,
            checks,
            criteria,
            reports,
            taskRollups,
            usageSummary,
          }}
          trackingHealth={
            tracking && !tracking.error ? tracking.data.trackingHealth : null
          }
          now={now}
          userLabels={members.labels}
          canDecide={canFinalize}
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
                <p className="text-fg-muted text-small">
                  <Spinner aria-label="Loading linked documents" />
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
            fallback={
              <p>
                <Spinner aria-label="Loading agent checklist" />
              </p>
            }
          ></Suspense>
          <Suspense
            fallback={
              <p>
                <Spinner aria-label="Loading authorization evidence" />
              </p>
            }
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
      const [activity, executions, members] = await Promise.all([
        sources.activity,
        sources.executions,
        loadMemberLabels(orgId),
      ])
      return (
        <RunActivityPanel
          detail={{ run, activity, executions }}
          query={query}
          people={members}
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
  canRecordExternal = false,
  params,
  searchParams,
  canViewDocs = false,
  canMaintainDocs = false,
  canViewTranscripts = false,
  canDownloadArchives = false,
}: {
  orgId: string
  canFinalize?: boolean
  canRecordExternal?: boolean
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
      <div className="flex flex-col gap-4">
        <TimelineHeader
          breadcrumbs={[{ label: 'Runs', href: '/runs' }]}
          title="Run"
          status="failed"
          recordId={runId}
          startedAt={null}
        />
        <Callout tone="negative" role="alert" label="Run could not be loaded">
          {result.error.message}
        </Callout>
      </div>
    )
  const run = result.data
  const now = nowUnixSeconds()
  const [issue, executions, usageSummary, taskRollups, finalizationTasks] =
    await Promise.all([
      sources.issue,
      sources.executions,
      sources.usageSummary,
      sources.taskRollups,
      canFinalize ? sources.tasks : Promise.resolve(null),
    ])

  const activeSection = resolveRunSection(query, canViewTranscripts)
  const activeLabel =
    DELIVERY_RUN_SECTIONS.find(
      (label) => label.toLowerCase() === activeSection
    ) ?? 'Overview'
  const docsAttention =
    run.docsStatus === 'needs-attention' || run.docsStatus === 'failing'
  const displayStatus = ['completed', 'failed', 'canceled'].includes(run.status)
    ? (run.result ?? run.status)
    : run.status
  const durationSeconds =
    run.startedAt !== null
      ? Math.max(0, (run.completedAt ?? now) - run.startedAt)
      : null
  const usageTotals = summarizeUsageTotals(
    usageSummary.error ? null : usageSummary.data,
    taskRollups.error ? [] : taskRollups.data
  )

  const canRetryLifecycle =
    canFinalize &&
    !run.issueLifecycleResolution &&
    run.finalization?.issueLifecycle === 'blocked'
  const canResolveRun =
    canFinalize && !['completed', 'failed', 'canceled'].includes(run.status)

  const headerActions =
    canViewDocs || canRetryLifecycle || canResolveRun ? (
      <>
        {canViewDocs ? (
          <Link
            href={`/projects/${encodeURIComponent(run.projectId)}/change-tours/${encodeURIComponent(run.issueId)}?run=${encodeURIComponent(run.id)}`}
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
          >
            <MapIcon aria-hidden="true" className="size-3.5" />
            Change Tour
          </Link>
        ) : null}
        {canRetryLifecycle ? (
          <RetryIssueLifecycle
            runId={run.id}
            reason={run.finalization?.issueLifecycleReason ?? null}
          />
        ) : null}
        {canResolveRun ? (
          <RunFinalization
            runId={run.id}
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
      </>
    ) : undefined

  const breadcrumbs = [
    { label: 'Runs', href: '/runs' },
    ...(issue.data
      ? [
          {
            label: issue.data.identifier,
            href: `/issues/${encodeURIComponent(issue.data.identifier)}`,
          },
        ]
      : query.issueRef
        ? [
            {
              label: query.issueRef,
              href: `/issues/${encodeURIComponent(query.issueRef)}/runs`,
            },
          ]
        : []),
  ]

  const triggerNode = run.sourceRef ? (
    <span>
      {run.strategy} ·{' '}
      <span className="font-mono text-xs">{run.sourceRef}</span>
    </span>
  ) : (
    <span className="capitalize">{run.strategy} run</span>
  )

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <TimelineHeader
        breadcrumbs={breadcrumbs}
        title={runLabel({
          issueIdentifier: issue.data?.identifier,
          title: run.title,
          number: run.number,
        })}
        status={displayStatus}
        extraBadges={
          <Badge variant="outline" tone="neutral">
            <span className="capitalize">{run.strategy}</span>
          </Badge>
        }
        actions={headerActions}
        recordId={run.id}
        trigger={triggerNode}
        startedAt={run.startedAt ?? run.createdAt}
        durationSeconds={durationSeconds}
        agentCount={executions.data?.data.length ?? null}
        totalTokens={usageTotals.totalTokens}
        totalCostUsd={usageTotals.totalCostUsd}
        costCurrency={usageTotals.costCurrency}
        costBasis={usageTotals.costBasis}
      />

      {canRecordExternal &&
      !['completed', 'canceled', 'failed'].includes(run.status) ? (
        <RecordExternalWork runId={run.id} issueId={run.issueId} />
      ) : null}

      {canViewDocs && docsAttention ? (
        <Callout
          tone="warning"
          role="status"
          label={
            run.docsStatus === 'failing'
              ? 'Docs obligations are failing'
              : 'Docs needs attention'
          }
        >
          {canMaintainDocs ? (
            <a
              href={`/projects/${encodeURIComponent(run.projectId)}/docs/maintain`}
              className="underline underline-offset-4"
            >
              Open Docs Maintain to resolve open obligations.
            </a>
          ) : (
            'Documentation obligations are unresolved for this Run.'
          )}
        </Callout>
      ) : null}

      <RunTabs
        runId={run.id}
        query={query}
        canViewTranscripts={canViewTranscripts}
      >
        <section aria-label={activeLabel} className="mt-4">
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
              run={run}
              query={query}
              now={now}
              canFinalize={canFinalize}
              canViewDocs={canViewDocs}
              canViewTranscripts={canViewTranscripts}
              canDownloadArchives={canDownloadArchives}
              canMaintainDocs={canMaintainDocs}
            />
          </Suspense>
        </section>
      </RunTabs>
    </div>
  )
}
