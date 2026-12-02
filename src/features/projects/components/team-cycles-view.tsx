import Link from 'next/link'
import type { Cycle, Issue } from '@876/projects/contracts'

import { formatDate } from '@/features/projects/format-date'
import { Card, CardContent } from '@/design-system/data/card'
import { Callout } from '@/design-system/data/callout'

function percent(cycle: Cycle) {
  return cycle.progress.total === 0
    ? 0
    : Math.round((cycle.progress.completed / cycle.progress.total) * 100)
}

function CycleCard({ cycle, issues }: { cycle: Cycle; issues?: Issue[] }) {
  const { progress } = cycle
  return (
    <li>
      <Card>
        <CardContent>
          <div className="flex flex-col gap-2 p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <Link
                href={`/cycles/${encodeURIComponent(cycle.id)}`}
                className="text-fg text-small font-medium hover:underline"
              >
                {cycle.name}
              </Link>
              <span className="text-fg-muted text-caption tabular-nums">
                {formatDate(cycle.startsAt)} to {formatDate(cycle.endsAt)}
              </span>
            </div>
            <progress
              className="w-full"
              max={Math.max(progress.total, 1)}
              value={progress.completed}
              aria-label={`${cycle.name} progress`}
            />
            <p className="text-fg-muted text-caption tabular-nums">
              {progress.completed} of {progress.total} done ({percent(cycle)}%),{' '}
              {progress.started} started. Estimate{' '}
              {progress.completedEstimatePoints}/{progress.estimatePoints}.
              Scope +{progress.scopeAdded} / -{progress.scopeRemoved}.
            </p>
            {issues ? (
              issues.length === 0 ? (
                <p className="text-fg-muted text-small">
                  No issues in this cycle yet.
                </p>
              ) : (
                <ul className="divide-line divide-y" aria-label="Cycle issues">
                  {issues.map((issue) => (
                    <li key={issue.id} className="text-small py-1.5">
                      <Link
                        href={`/issues/${encodeURIComponent(issue.identifier)}`}
                        className="hover:underline"
                      >
                        {issue.identifier} · {issue.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              )
            ) : null}
          </div>
        </CardContent>
      </Card>
    </li>
  )
}

function Section({
  title,
  cycles,
  empty,
  issuesFor,
}: {
  title: string
  cycles: Cycle[]
  empty: string
  issuesFor?: (cycle: Cycle) => Issue[]
}) {
  const headingId = `team-cycles-${title.toLowerCase()}`
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h2 id={headingId} className="text-fg text-heading font-medium">
        {title}
      </h2>
      {cycles.length === 0 ? (
        <p className="text-fg-muted text-small">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {cycles.map((cycle) => (
            <CycleCard
              key={cycle.id}
              cycle={cycle}
              issues={issuesFor?.(cycle)}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

export function TeamCyclesView({
  teamId,
  cycles,
  issues,
  enabled,
  loadError,
}: {
  teamId: string
  cycles: Cycle[]
  issues: Issue[]
  enabled: boolean
  loadError?: string | null
}) {
  if (loadError)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Team cycles could not be loaded"
      >
        {loadError}
      </Callout>
    )
  if (cycles.length === 0)
    return (
      <p className="text-fg-muted text-small" role="status">
        {enabled
          ? 'No cycles yet. The scheduler creates upcoming cycles shortly.'
          : 'Cycles are not enabled for this Team.'}{' '}
        <Link
          href={`/settings/teams/${encodeURIComponent(teamId)}`}
          className="underline"
        >
          Cycle settings
        </Link>
      </p>
    )
  const active = cycles.filter((cycle) => cycle.status === 'active')
  const upcoming = cycles.filter((cycle) => cycle.status === 'upcoming')
  const past = cycles
    .filter((cycle) => cycle.status === 'completed')
    .sort((a, b) => b.endsAt - a.endsAt)
  return (
    <div className="flex flex-col gap-6">
      <Section
        title="Current"
        cycles={active}
        empty="No cycle is running right now."
        issuesFor={(cycle) =>
          issues.filter((issue) => issue.cycleId === cycle.id)
        }
      />
      <Section title="Upcoming" cycles={upcoming} empty="No upcoming cycles." />
      <Section title="Past" cycles={past} empty="No completed cycles." />
    </div>
  )
}
