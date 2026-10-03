import Link from 'next/link'
import type { AgentExecution, VerificationCheck } from '@876/projects/contracts'
import { Badge } from '@876/ui/badge'
import type {
  ExecutionTreeNode,
  ExecutionReportPreview,
} from '@/types/delivery-display'
import { buildExecutionTree } from '../lib/execution-tree'
import { ExecutionAttribution } from './execution-attribution'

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
      <div className="space-y-2 rounded-md border p-3">
        <ExecutionAttribution execution={execution} />
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Badge
            variant={
              execution.status === 'failed' ||
              execution.status === 'quota-exhausted' ||
              execution.status === 'killed'
                ? 'destructive'
                : 'outline'
            }
            className="capitalize"
          >
            {execution.status.replaceAll('-', ' ')}
          </Badge>
          {execution.briefId ? <span>Attempt {node.attempt}</span> : null}
          {execution.accepted ? (
            <Badge variant="secondary">Accepted</Badge>
          ) : null}
          {seconds !== null ? (
            <span>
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
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
          <Link
            className="underline underline-offset-4"
            href={`/delivery/executions/${execution.id}`}
          >
            Open execution
          </Link>
          {latestReport ? (
            <Link
              className="underline underline-offset-4"
              href={`/reports/delivery/${latestReport.id}`}
            >
              {reportsComplete ? '' : 'Visible '}
              {latestReport.status} report #{latestReport.sequence}
            </Link>
          ) : (
            <span className="text-muted-foreground">
              {reportsComplete ? 'No report' : 'Report status not loaded'}
            </span>
          )}
          <span aria-label="Verification summary">
            {checksComplete
              ? `${verification.passed} passed · ${verification.failed} failed · ${verification.pending} pending`
              : 'Verification unavailable'}
          </span>
        </div>
      </div>
      {node.children.length ? (
        <details open className="mt-2">
          <summary className="cursor-pointer text-sm">
            {node.children.length} delegated execution
            {node.children.length === 1 ? '' : 's'}
          </summary>
          <ul className="mt-2 space-y-3 border-l pl-3 sm:pl-5">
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
      <p className="text-muted-foreground text-sm">
        No agent executions recorded.
      </p>
    )
  return (
    <ul aria-label="Agent executions" className="space-y-4">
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
