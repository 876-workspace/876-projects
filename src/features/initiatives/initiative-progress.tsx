import type { InitiativeRollup } from '@876/projects/contracts'

import { StatusChip } from '@/design-system/data/status-dot'
import {
  progressCounts,
  progressText,
  summarizeHealthRollup,
} from './initiative-display'

/** Derived progress and the Active Projects health rollup. Never an input. */
export function InitiativeProgress({
  rollup,
}: {
  rollup: InitiativeRollup | null
}) {
  if (!rollup)
    return (
      <section aria-label="Progress" className="flex flex-col gap-1">
        <h2 className="text-fg text-small font-semibold">Progress</h2>
        <p className="text-fg-muted text-small">No progress data</p>
      </section>
    )
  const health = summarizeHealthRollup(rollup)
  const percentage = rollup.percentage
  return (
    <section aria-label="Progress" className="flex flex-col gap-3">
      <h2 className="text-fg text-small font-semibold">Progress</h2>
      <div className="flex flex-wrap items-center gap-3">
        <span
          className={`text-2xl font-medium ${percentage === null ? 'text-fg-muted' : 'tabular-nums'}`}
        >
          {progressText(rollup)}
        </span>
        {percentage === null ? null : (
          <span
            role="progressbar"
            aria-label="Initiative progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(percentage)}
            className="bg-fg/[0.08] h-2 w-48 max-w-full overflow-hidden rounded-full"
          >
            <span
              className="bg-good block h-full rounded-full"
              style={{ width: `${percentage}%` }}
            />
          </span>
        )}
      </div>
      <p className="text-fg-muted text-caption">
        {progressCounts(rollup)}. Completed Projects: {rollup.completedProjects}
        . Reaching 100% never completes an Initiative.
      </p>
      <div
        className="flex flex-wrap items-center gap-2"
        aria-label="Active Projects health"
      >
        <span className="text-fg-muted text-caption">
          Active Projects health
        </span>
        <StatusChip tone={health.tone}>{health.label}</StatusChip>
        <span className="text-fg text-small">{health.words}</span>
      </div>
    </section>
  )
}
