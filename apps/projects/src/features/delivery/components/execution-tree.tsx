import Link from 'next/link'
import type { AgentExecution, VerificationCheck } from '@876/projects/contracts'
import type {
  ExecutionTreeNode,
  ExecutionReportPreview,
} from '@/types/delivery-display'
import { StatusDot } from '@/design-system/data/status-dot'
import { buildExecutionTree } from '../lib/execution-tree'
import { ExecutionAttribution } from './execution-attribution'

const linkClass =
  'focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'

function ExecutionNode({
  node,
  now,
  reportsComplete,
  checksComplete,
}: {
  node: ExecutionTreeNode
  now: number
  reportsComplete: boolean
  checksComplete: boolean
}) {
  const { execution, verification, latestReport } = node
  const seconds =
    execution.startedAt === null
      ? null
      : Math.max(0, (execution.finishedAt ?? now) - execution.startedAt)
  return (
    <li className="min-w-0">
      <div className="border-line flex flex-col gap-2 rounded-[10px] border p-3">
        <ExecutionAttribution execution={execution} />
        <div className="text-fg-muted flex flex-wrap items-center gap-2 text-[11.5px]">
          <StatusDot
            tone={
              execution.status === 'failed' ||
              execution.status === 'quota-exhausted' ||
              execution.status === 'killed'
                ? 'negative'
                : execution.status === 'completed' ||
                    execution.status === 'succeeded'
                  ? 'positive'
                  : 'neutral'
            }
          >
            <span className="capitalize">
              {execution.status.replaceAll('-', ' ')}
            </span>
          </StatusDot>
          {execution.briefId ? <span>Attempt {node.attempt}</span> : null}
          {execution.accepted ? (
            <StatusDot tone="positive">Accepted</StatusDot>
          ) : null}
          {seconds !== null ? (
            <span className="tabular-nums">
              {Math.floor(seconds / 60)}m {Math.floor(seconds % 60)}s
            </span>
          ) : null}
          {(execution.reasoningEffort ?? execution.rawReasoningEffort) ? (
            <span>
              Reasoning:{' '}
              {execution.reasoningEffort ?? execution.rawReasoningEffort}
            </span>
          ) : null}
          {execution.startedAt !== null ? (
            <time dateTime={new Date(execution.startedAt * 1000).toISOString()}>
              Started{' '}
              {new Date(execution.startedAt * 1000).toLocaleString('en-US', {
                timeZone: 'UTC',
              })}{' '}
              UTC
            </time>
          ) : null}
        </div>
        <div className="text-fg flex flex-wrap gap-x-3 gap-y-1 text-[11.5px]">
          <Link
            className={linkClass}
            href={`/delivery/executions/${execution.id}`}
          >
            Open execution
          </Link>
          {latestReport ? (
            <Link
              className={linkClass}
              href={`/reports/delivery/${latestReport.id}`}
            >
              {reportsComplete ? '' : 'Visible '}
              {latestReport.status} report #{latestReport.sequence}
            </Link>
          ) : (
            <span className="text-fg-muted">
              {reportsComplete ? 'No report' : 'Report status not loaded'}
            </span>
          )}
          <span aria-label="Verification summary" className="text-fg-muted">
            {checksComplete
              ? `${verification.passed} passed · ${verification.failed} failed · ${verification.pending} pending`
              : 'Verification unavailable'}
          </span>
        </div>
      </div>
      {node.children.length ? (
        <details open className="mt-2">
          <summary className="text-fg cursor-pointer text-[12.5px]">
            {node.children.length} delegated execution
            {node.children.length === 1 ? '' : 's'}
          </summary>
          <ul className="border-line mt-2 flex flex-col gap-3 border-l pl-3 sm:pl-5">
            {node.children.map((child) => (
              <ExecutionNode
                key={child.execution.id}
                node={child}
                now={now}
                reportsComplete={reportsComplete}
                checksComplete={checksComplete}
              />
            ))}
          </ul>
        </details>
      ) : null}
    </li>
  )
}

export function ExecutionTree({
  executions,
  reports,
  checks,
  now,
  reportsComplete = true,
  checksComplete = true,
}: {
  executions: readonly AgentExecution[]
  reports: readonly ExecutionReportPreview[]
  checks: readonly VerificationCheck[]
  now: number
  reportsComplete?: boolean
  checksComplete?: boolean
}) {
  const roots = buildExecutionTree(executions, reports, checks)
  if (!roots.length)
    return (
      <p className="text-fg-muted text-[12.5px]">
        No agent executions recorded.
      </p>
    )
  return (
    <ul aria-label="Agent executions" className="flex flex-col gap-4">
      {roots.map((node) => (
        <ExecutionNode
          key={node.execution.id}
          node={node}
          now={now}
          reportsComplete={reportsComplete}
          checksComplete={checksComplete}
        />
      ))}
    </ul>
  )
}
