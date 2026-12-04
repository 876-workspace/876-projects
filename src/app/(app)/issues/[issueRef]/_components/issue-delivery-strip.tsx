import {
  isFailedRun,
  isSuccessfulRun,
  isTerminalRun,
} from '@876/projects/contracts'
import type {
  Execution,
  IssueDeliveryProjection,
  Run,
} from '@876/projects/contracts'

import {
  InsightList,
  InsightTile,
  InsightZeroSummary,
  type InsightState,
} from '@/design-system/insights'

type Count = { label: string; value: number; tone?: 'negative' }

function runCounts(runs: readonly Run[]): Count[] {
  let active = 0
  let completed = 0
  let failed = 0
  let canceled = 0
  let other = 0
  for (const run of runs) {
    if (!isTerminalRun(run)) active += 1
    // Checked before failure: a canceled Run is never counted as failed.
    else if (run.status === 'canceled' || run.result === 'canceled')
      canceled += 1
    else if (isSuccessfulRun(run)) completed += 1
    else if (isFailedRun(run)) failed += 1
    else other += 1
  }
  return [
    { label: 'Active', value: active },
    { label: 'Completed', value: completed },
    { label: 'Failed', value: failed, tone: 'negative' },
    ...(canceled ? [{ label: 'Canceled', value: canceled }] : []),
    ...(other ? [{ label: 'Other ended', value: other }] : []),
  ]
}

function executionCounts(executions: readonly Execution[]): Count[] {
  const count = (...statuses: Execution['status'][]) =>
    executions.filter((execution) => statuses.includes(execution.status)).length
  const canceled = count('canceled')
  const stopped = count('killed', 'interrupted', 'quota-exhausted')
  return [
    { label: 'Active', value: count('queued', 'running') },
    { label: 'Completed', value: count('completed') },
    { label: 'Failed', value: count('failed'), tone: 'negative' },
    ...(canceled ? [{ label: 'Canceled', value: canceled }] : []),
    ...(stopped ? [{ label: 'Stopped', value: stopped }] : []),
  ]
}

const NOT_LOADED: InsightState = {
  kind: 'unavailable',
  reason: 'Could not be loaded',
}

function CountTile({
  title,
  counts,
  emptyMessage,
}: {
  title: string
  /** Null when the records could not be loaded. */
  counts: Count[] | null
  emptyMessage: string
}) {
  return (
    <InsightTile
      title={title}
      size="compact"
      state={counts ? { kind: 'ready' } : NOT_LOADED}
    >
      {counts === null ? null : counts.every((entry) => entry.value === 0) ? (
        <InsightZeroSummary>{emptyMessage}</InsightZeroSummary>
      ) : (
        <dl className="flex flex-wrap gap-x-4 gap-y-1">
          {counts.map((entry) => (
            <div key={entry.label} className="flex flex-col-reverse">
              <dt className="text-caption text-fg-muted">{entry.label}</dt>
              <dd
                className={
                  entry.tone && entry.value > 0
                    ? 'text-bad text-[18px] leading-6 font-medium tabular-nums'
                    : 'text-[18px] leading-6 font-medium tabular-nums'
                }
              >
                {entry.value}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </InsightTile>
  )
}

function pullRequestRows(urls: readonly string[], state: string) {
  return urls.map((url) => ({
    key: url,
    href: url,
    title: /\/pull\/(\d+)/.test(url)
      ? `#${url.match(/\/pull\/(\d+)/)![1]}`
      : url,
    meta: state,
  }))
}

/**
 * Runs, executions, verification checks and pull requests of one Issue, from
 * the records the Runs tab already loads.
 */
export function IssueDeliveryStrip({
  runs,
  executions,
  executionRunCount,
  projection,
}: {
  runs: readonly Run[]
  /** Null when any execution list failed: a partial count would read as fact. */
  executions: readonly Execution[] | null
  /** How many of the latest Runs the executions were read from. */
  executionRunCount: number
  projection: IssueDeliveryProjection | null
}) {
  const evidence = projection?.evidence
  const pullRequests = evidence
    ? [
        ...pullRequestRows(evidence.openPullRequests, 'Open'),
        ...pullRequestRows(evidence.mergedPullRequests, 'Merged'),
      ]
    : null
  return (
    <div
      role="group"
      aria-label="Delivery summary"
      className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2"
    >
      <CountTile
        title="Runs"
        counts={runCounts(runs)}
        emptyMessage="No Runs yet"
      />
      <CountTile
        title={
          runs.length > executionRunCount
            ? `Executions, latest ${executionRunCount} Runs`
            : 'Executions'
        }
        counts={executions ? executionCounts(executions) : null}
        emptyMessage="No executions yet"
      />
      <CountTile
        title="Verification checks"
        counts={
          evidence
            ? [
                { label: 'Passed', value: evidence.verificationPassed },
                {
                  label: 'Failed',
                  value: evidence.verificationFailed,
                  tone: 'negative',
                },
              ]
            : null
        }
        emptyMessage="No passed or failed checks"
      />
      <InsightTile
        title="Pull requests"
        size="compact"
        state={pullRequests ? { kind: 'ready' } : NOT_LOADED}
      >
        {pullRequests === null ? null : pullRequests.length === 0 ? (
          <InsightZeroSummary>
            No open or merged pull requests
          </InsightZeroSummary>
        ) : (
          <InsightList rows={pullRequests} maxItems={pullRequests.length} />
        )}
      </InsightTile>
    </div>
  )
}
