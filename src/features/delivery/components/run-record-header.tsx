import { Suspense } from 'react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { totalTokens } from '@876/projects/contracts'
import { nowUnixSeconds } from '@876/projects/shared/core/lib/timestamps'

import { MapIcon, PlayCircleIcon } from '@/components/ui/icons'
import { RecordDetail } from '@/design-system/adaptive/record-detail/record-detail'
import { Badge } from '@/design-system/primitives/badge'
import { buttonVariants } from '@/design-system/primitives/button'
import { IconTile } from '@/design-system/primitives/icon-tile'
import { RecordStepper } from '@/features/records/record-stepper'
import {
  loadIssue,
  loadRun,
  loadRunExecutions,
  loadRunTasks,
} from '@/lib/records/loaders'

import { formatCompactNumber } from '@/features/usage/usage-amounts'

import { loadRunUsage } from '../lib/load-run-detail'
import { runLabel } from '../lib/run-label'
import { RetryIssueLifecycle, RunFinalization } from './run-finalization'
import { timelineFacts } from './timeline/timeline-header'
import { statusBadgeTone } from './timeline/timeline-model'

const ENDED = ['completed', 'failed', 'canceled']

/** The run's tokens, read apart so that the header does not wait for them. */
async function RunTokensFact({ orgId, runId }: RunRef) {
  const { data } = await loadRunUsage(orgId, runId)
  return <>{formatCompactNumber(data && totalTokens(data.total))} tokens</>
}

type RunRef = { orgId: string; runId: string }

/** The run's header, drawn by its layout. */
export async function RunRecordHeader({
  orgId,
  runId,
  canFinalize,
  canViewDocs,
}: {
  orgId: string
  runId: string
  canFinalize: boolean
  canViewDocs: boolean
}) {
  const result = await loadRun(orgId, runId)
  if (result.error?.code === 'projects/run-not-found') notFound()
  // The page under this says why the run could not be read.
  if (result.error || !result.data) return null
  const run = result.data
  const [issue, executions, tasks] = await Promise.all([
    loadIssue(orgId, run.issueId),
    loadRunExecutions(orgId, runId),
    canFinalize ? loadRunTasks(orgId, runId) : Promise.resolve(null),
  ])
  const ended = ENDED.includes(run.status)
  const status = ended ? (run.result ?? run.status) : run.status
  const title = runLabel({
    issueIdentifier: issue.data?.identifier,
    title: run.title,
    number: run.number,
  })
  const retry =
    canFinalize &&
    !run.issueLifecycleResolution &&
    run.finalization?.issueLifecycle === 'blocked'
  const resolve = canFinalize && !ended

  return (
    <>
      <RecordStepper
        resource="projects.runs"
        recordId={run.id}
        basePath="/runs"
        listLabel="Runs"
        noun="run"
      />
      <RecordDetail.Header
        media={
          <IconTile tone="violet" variant="solid" size="xl">
            <PlayCircleIcon aria-hidden="true" />
          </IconTile>
        }
        title={title}
        status={{
          label: status.replaceAll('-', ' ').replaceAll('_', ' '),
          tone: statusBadgeTone(status),
        }}
        meta={[
          <Badge key="strategy" variant="outline" tone="neutral">
            <span className="capitalize">{run.strategy}</span>
          </Badge>,
          issue.data ? (
            <Link
              key="issue"
              href={`/issues/${encodeURIComponent(issue.data.identifier)}`}
              className="font-mono hover:underline"
            >
              {issue.data.identifier}
            </Link>
          ) : null,
          ...timelineFacts({
            recordId: run.id,
            trigger: run.sourceRef ? (
              <span className="font-mono text-xs">{run.sourceRef}</span>
            ) : null,
            startedAt: run.startedAt ?? run.createdAt,
            durationSeconds:
              run.startedAt === null
                ? null
                : Math.max(
                    0,
                    (run.completedAt ?? nowUnixSeconds()) - run.startedAt
                  ),
            agentCount: executions.data?.data.length ?? null,
          }),
          <Suspense key="tokens" fallback="… tokens">
            <RunTokensFact orgId={orgId} runId={runId} />
          </Suspense>,
        ]}
      />
      {canViewDocs || retry || resolve ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {canViewDocs ? (
            <Link
              href={`/projects/${encodeURIComponent(run.projectId)}/change-tours/${encodeURIComponent(run.issueId)}?run=${encodeURIComponent(run.id)}`}
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              <MapIcon aria-hidden="true" className="size-3.5" />
              Change Tour
            </Link>
          ) : null}
          {retry ? (
            <RetryIssueLifecycle
              runId={run.id}
              reason={run.finalization?.issueLifecycleReason ?? null}
            />
          ) : null}
          {resolve ? (
            <RunFinalization
              runId={run.id}
              tasks={
                tasks && !tasks.error
                  ? tasks.data.data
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
        </div>
      ) : null}
    </>
  )
}
