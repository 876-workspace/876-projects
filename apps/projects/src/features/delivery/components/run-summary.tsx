import Link from 'next/link'
import type {
  Run,
  Execution,
  Verification,
  AcceptanceCriterion,
} from '@876/projects/contracts'
import { StatusDot } from '@/design-system/data/status-dot'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ExecutionAttribution } from './execution-attribution'

export function VerificationSummary({
  checks,
}: {
  checks: readonly Verification[]
}) {
  const counts = { passed: 0, failed: 0, pending: 0, skipped: 0 }
  for (const check of checks) counts[check.status]++
  return (
    <span className="inline-flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-[11.5px]">
      <span className="text-good">✓ {counts.passed} passed</span>
      <span
        className={counts.failed ? 'text-bad font-medium' : 'text-fg-muted'}
      >
        × {counts.failed} failed
      </span>
      <span className="text-warn">◌ {counts.pending} pending</span>
      <span className="text-fg-muted">– {counts.skipped} skipped</span>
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
  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-fg min-w-0 text-[17px] font-medium tracking-tight [overflow-wrap:anywhere] break-words">
            Run #{run.number} · {run.title}
          </h2>
          <StatusDot tone={runStatusTone(run.status)}>
            <span className="capitalize">{run.status}</span>
          </StatusDot>
          <StatusDot tone="neutral">
            <span className="capitalize">{run.strategy}</span>
          </StatusDot>
        </div>
        {issue ? (
          <Link
            href={`/issues/${issue.identifier}`}
            className="focus-visible:outline-info mt-2 inline-block max-w-full min-w-0 rounded-sm text-[12.5px] [overflow-wrap:anywhere] break-words underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            {issue.identifier} · {issue.title}
          </Link>
        ) : null}
      </div>
      <ProjectsCard>
        <dl className="grid gap-3 text-[12.5px] sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-fg-muted">Owner</dt>
            <dd className="text-fg [overflow-wrap:anywhere] break-words">
              {ownerLabel ?? run.createdByUserId ?? 'Not recorded'}
            </dd>
          </div>
          <div>
            <dt className="text-fg-muted">Executions</dt>
            <dd className="text-fg">{executions?.length ?? 'Unavailable'}</dd>
          </div>
          <div>
            <dt className="text-fg-muted">Reports on this page</dt>
            <dd className="text-fg">
              {reportCount ?? 'Unavailable'}
              {reportsHaveMore ? '+' : ''}
            </dd>
          </div>
          <div>
            <dt className="text-fg-muted">Verification</dt>
            <dd className="text-fg">
              {checks ? <VerificationSummary checks={checks} /> : 'Unavailable'}
            </dd>
          </div>
          <div>
            <dt className="text-fg-muted">Acceptance</dt>
            <dd className="text-fg">
              {criteria
                ? `${criteria.filter((c) => c.status === 'passed' || c.status === 'waived').length} / ${criteria.length} resolved`
                : 'Unavailable'}
            </dd>
          </div>
          <div>
            <dt className="text-fg-muted">Base branch</dt>
            <dd className="text-fg [overflow-wrap:anywhere] break-words">
              {run.baseBranch ?? 'Not recorded'}
            </dd>
          </div>
          <div>
            <dt className="text-fg-muted">Working branch</dt>
            <dd className="text-fg [overflow-wrap:anywhere] break-words">
              {run.workingBranch ?? 'Not recorded'}
            </dd>
          </div>
          <div>
            <dt className="text-fg-muted">Duration</dt>
            <dd className="text-fg">
              {duration === null
                ? 'Not started'
                : `${Math.floor(duration / 60)} minutes`}
            </dd>
          </div>
        </dl>
        {orchestrators.length ? (
          <div className="mt-4 flex flex-col gap-2">
            <h3 className="text-fg text-[12.5px] font-medium">Orchestrators</h3>
            {orchestrators.map((e) => (
              <ExecutionAttribution key={e.id} execution={e} />
            ))}
          </div>
        ) : null}
      </ProjectsCard>
    </div>
  )
}
