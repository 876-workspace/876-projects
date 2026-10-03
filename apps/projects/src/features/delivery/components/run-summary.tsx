import Link from 'next/link'
import { Badge } from '@876/ui/badge'
import type {
  ImplementationRun,
  AgentExecution,
  VerificationCheck,
  AcceptanceCriterion,
} from '@876/projects/contracts'
import { ExecutionAttribution } from './execution-attribution'

export function VerificationSummary({
  checks,
}: {
  checks: readonly VerificationCheck[]
}) {
  const counts = { passed: 0, failed: 0, pending: 0, skipped: 0 }
  for (const check of checks) counts[check.status]++
  return (
    <span>
      {counts.passed} passed · {counts.failed} failed · {counts.pending} pending
      · {counts.skipped} skipped
    </span>
  )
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
}: {
  run: ImplementationRun
  issue: { identifier: string; title: string } | null
  executions: readonly AgentExecution[] | null
  checks: readonly VerificationCheck[] | null
  criteria: readonly AcceptanceCriterion[] | null
  reportCount: number | null
  reportsHaveMore: boolean
  now: number
}) {
  const orchestrators =
    executions?.filter((e) => e.role === 'orchestrator') ?? []
  const duration =
    run.startedAt === null
      ? null
      : Math.max(0, (run.completedAt ?? now) - run.startedAt)
  return (
    <div className="space-y-4">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-xl font-semibold">
            Run #{run.number} · {run.title}
          </h2>
          <Badge
            variant={
              run.status === 'failed' || run.status === 'blocked'
                ? 'destructive'
                : 'outline'
            }
            className="capitalize"
          >
            {run.status}
          </Badge>
          <Badge variant="secondary" className="capitalize">
            {run.strategy}
          </Badge>
        </div>
        {issue ? (
          <Link
            href={`/issues/${issue.identifier}`}
            className="mt-2 inline-block text-sm underline underline-offset-4"
          >
            {issue.identifier} · {issue.title}
          </Link>
        ) : null}
      </div>
      <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <dt className="text-muted-foreground">Executions</dt>
          <dd>{executions?.length ?? 'Unavailable'}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Reports on this page</dt>
          <dd>
            {reportCount ?? 'Unavailable'}
            {reportsHaveMore ? '+' : ''}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Verification</dt>
          <dd>
            {checks ? <VerificationSummary checks={checks} /> : 'Unavailable'}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Acceptance</dt>
          <dd>
            {criteria
              ? `${criteria.filter((c) => c.status === 'passed' || c.status === 'waived').length} / ${criteria.length} resolved`
              : 'Unavailable'}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Base branch</dt>
          <dd className="break-words">{run.baseBranch ?? 'Not recorded'}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Working branch</dt>
          <dd className="break-words">{run.workingBranch ?? 'Not recorded'}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Duration</dt>
          <dd>
            {duration === null
              ? 'Not started'
              : `${Math.floor(duration / 60)} minutes`}
          </dd>
        </div>
      </dl>
      {orchestrators.length ? (
        <div className="space-y-2">
          <h3 className="text-sm font-medium">Orchestrators</h3>
          {orchestrators.map((e) => (
            <ExecutionAttribution key={e.id} execution={e} />
          ))}
        </div>
      ) : null}
    </div>
  )
}
