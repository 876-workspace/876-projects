import type {
  Run,
  Execution,
  Verification,
  AcceptanceCriterion,
} from '@876/projects/contracts'
import { EntityChip } from '@/components/patterns/entity-chip'
import { Badge } from '@/design-system/primitives/badge'
import { Stat } from '@/design-system/data/stat'
import { VerificationBar } from './verification-bar.js'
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
        <Badge variant="dot" tone="positive">
          {counts.passed} passed
        </Badge>
        <Badge variant="dot" tone="negative">
          {counts.failed} failed
        </Badge>
        <Badge variant="dot" tone="info">
          {counts.pending} pending
        </Badge>
        <Badge variant="dot" tone="neutral">
          {counts.skipped} skipped
        </Badge>
        {counts.waived > 0 && (
          <Badge variant="dot" tone="neutral">
            {counts.waived} waived
          </Badge>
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
          <Badge variant="dot" tone={runStatusTone(displayStatus)}>
            <span className="capitalize">{displayStatus}</span>
          </Badge>
          <Badge variant="dot" tone="neutral">
            <span className="capitalize">{run.strategy}</span>
          </Badge>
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
            <Stat
              label="Owner"
              value={
                <span className={!owner ? 'text-fg-muted text-heading' : 'text-heading'}>
                  {owner ?? 'Not recorded'}
                </span>
              }
            />
            <Stat
              label="Executions"
              value={
                <span
                  className={
                    executions === null
                      ? 'text-fg-muted text-heading'
                      : 'text-heading'
                  }
                >
                  {executions?.length ?? 'Unavailable'}
                </span>
              }
            />
            <Stat
              label="Reports on this page"
              value={
                <span
                  className={
                    reportCount === null
                      ? 'text-fg-muted text-heading'
                      : 'text-heading'
                  }
                >
                  {reportCount === null
                    ? 'Unavailable'
                    : `${reportCount}${reportsHaveMore ? '+' : ''}`}
                </span>
              }
            />
            <Stat
              label="Acceptance"
              value={
                <span
                  className={
                    criteria === null
                      ? 'text-fg-muted text-heading'
                      : 'text-heading'
                  }
                >
                  {criteria === null || resolvedCriteria === null
                    ? 'Unavailable'
                    : `${resolvedCriteria} / ${criteria.length} resolved`}
                </span>
              }
            />
            <Stat
              label="Base branch"
              value={
                run.baseBranch ? (
                  <EntityChip mono>{run.baseBranch}</EntityChip>
                ) : (
                  <span className="text-fg-muted text-heading">Not recorded</span>
                )
              }
            />
            <Stat
              label="Working branch"
              value={
                run.workingBranch ? (
                  <EntityChip mono>{run.workingBranch}</EntityChip>
                ) : (
                  <span className="text-fg-muted text-heading">Not recorded</span>
                )
              }
            />
            <Stat
              label="Duration"
              value={
                <span
                  className={
                    duration === null
                      ? 'text-fg-muted text-heading'
                      : 'text-heading'
                  }
                >
                  {duration === null
                    ? 'Not started'
                    : `${Math.floor(duration / 60)} minutes`}
                </span>
              }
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
