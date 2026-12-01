import type {
  Run,
  Execution,
  Verification,
  AcceptanceCriterion,
} from '@876/projects/contracts'
import { EntityChip } from '@/components/patterns/entity-chip'
import { StatusDot } from '@/design-system/data/status-dot'
import { StatBlock } from '@/design-system/data/stat-block'
import { VerificationBar } from '@/design-system/data/hatch-bar'
import { ExecutionAttribution } from './execution-attribution.js'
import { runLabel } from '../lib/run-label'
import { UNKNOWN_PERSON } from '@/lib/people/display'
import { Card, CardContent } from '@/design-system/data/card'

export function VerificationSummary({
  checks,
}: {
  checks: readonly Verification[]
}) {
  const counts = { passed: 0, failed: 0, pending: 0, skipped: 0, waived: 0 }
  for (const check of checks) {
    // A check that is running, or could not run on its machine, is still unresolved.
    const key =
      check.status === 'running' || check.status === 'could-not-run'
        ? 'pending'
        : check.status
    counts[key]++
  }
  return (
    <span className="flex min-w-0 flex-col gap-2">
      <VerificationBar
        passed={counts.passed}
        failed={counts.failed}
        pending={counts.pending}
        skipped={counts.skipped}
        label={`${counts.passed} passed, ${counts.failed} failed, ${counts.pending} pending, ${counts.skipped} skipped`}
      />
      <span className="flex min-w-0 flex-wrap gap-1.5">
        <StatusDot tone="positive">{counts.passed} passed</StatusDot>
        <StatusDot tone="negative">{counts.failed} failed</StatusDot>
        <StatusDot tone="info">{counts.pending} pending</StatusDot>
        <StatusDot tone="neutral">{counts.skipped} skipped</StatusDot>
        {counts.waived > 0 && (
          <StatusDot tone="neutral">{counts.waived} waived</StatusDot>
        )}
      </span>
    </span>
  )
}

function runStatusTone(
  status: string
): 'positive' | 'negative' | 'info' | 'neutral' {
  if (status === 'failed' || status === 'blocked') return 'negative'
  if (status === 'completed') return 'positive'
  if (status === 'implementing' || status === 'verifying') return 'info'
  return 'neutral'
}

export function RunSummary({
  run,
  issue,
  executions,
  checks,
  criteria,
  reportCount,
  reportsHaveMore,
  now,
  ownerLabel = null,
}: {
  run: Run
  issue: { identifier: string; title: string } | null
  executions: readonly Execution[] | null
  checks: readonly Verification[] | null
  criteria: readonly AcceptanceCriterion[] | null
  reportCount: number | null
  reportsHaveMore: boolean
  now: number
  ownerLabel?: string | null
}) {
  const orchestrators =
    executions?.filter((e) => e.role === 'orchestrator') ?? []
  const duration =
    run.startedAt === null
      ? null
      : Math.max(0, (run.completedAt ?? now) - run.startedAt)
  // The owner label is resolved by the caller; an unresolved creator still
  // reads as a person, never as a user ID.
  const owner = ownerLabel ?? (run.createdByUserId ? UNKNOWN_PERSON : null)
  const displayStatus = ['completed', 'failed', 'canceled'].includes(run.status)
    ? (run.result ?? run.status)
    : run.status
  const resolvedCriteria = criteria
    ? criteria.filter((c) => c.status === 'passed' || c.status === 'waived')
        .length
    : null
  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-fg text-heading min-w-0 font-medium tracking-tight [overflow-wrap:anywhere] break-words">
            {runLabel({
              issueIdentifier: issue?.identifier,
              title: run.title,
              number: run.number,
            })}
          </h2>
          <StatusDot tone={runStatusTone(displayStatus)}>
            <span className="capitalize">{displayStatus}</span>
          </StatusDot>
          <StatusDot tone="neutral">
            <span className="capitalize">{run.strategy}</span>
          </StatusDot>
        </div>
        {issue ? (
          <div className="mt-2 max-w-full">
            <EntityChip href={`/issues/${issue.identifier}`}>
              {issue.identifier} · {issue.title}
            </EntityChip>
          </div>
        ) : null}
      </div>
      <Card>
        <CardContent>
          <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
            <StatBlock
              size="sm"
              label="Owner"
              value={owner ?? 'Not recorded'}
              muted={!owner}
            />
            <StatBlock
              size="sm"
              label="Executions"
              value={executions?.length ?? 'Unavailable'}
              muted={executions === null}
            />
            <StatBlock
              size="sm"
              label="Reports on this page"
              value={
                reportCount === null
                  ? 'Unavailable'
                  : `${reportCount}${reportsHaveMore ? '+' : ''}`
              }
              muted={reportCount === null}
            />
            <StatBlock
              size="sm"
              label="Acceptance"
              value={
                criteria === null || resolvedCriteria === null
                  ? 'Unavailable'
                  : `${resolvedCriteria} / ${criteria.length} resolved`
              }
              muted={criteria === null}
            />
            <StatBlock
              size="sm"
              label="Base branch"
              value={
                run.baseBranch ? (
                  <EntityChip mono>{run.baseBranch}</EntityChip>
                ) : (
                  'Not recorded'
                )
              }
              muted={!run.baseBranch}
            />
            <StatBlock
              size="sm"
              label="Working branch"
              value={
                run.workingBranch ? (
                  <EntityChip mono>{run.workingBranch}</EntityChip>
                ) : (
                  'Not recorded'
                )
              }
              muted={!run.workingBranch}
            />
            <StatBlock
              size="sm"
              label="Duration"
              value={
                duration === null
                  ? 'Not started'
                  : `${Math.floor(duration / 60)} minutes`
              }
              muted={duration === null}
            />
            <div className="flex min-w-0 flex-col items-start gap-2">
              <span className="text-fg-muted text-caption block truncate">
                Verification
              </span>
              {checks ? (
                <VerificationSummary checks={checks} />
              ) : (
                <span className="text-fg-muted text-heading block leading-snug font-medium tracking-tight">
                  Unavailable
                </span>
              )}
            </div>
          </div>
          {orchestrators.length ? (
            <div className="mt-4 flex flex-col gap-2">
              <h3 className="text-fg text-small font-medium">Orchestrators</h3>
              {orchestrators.map((e) => (
                <ExecutionAttribution key={e.id} execution={e} />
              ))}
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  )
}
