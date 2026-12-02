import type { Project } from '@876/projects/contracts'

import { Badge } from '@/design-system/primitives/badge'
import { projectHealthTone } from '@/features/projects/status-tones'

import { presentHealth } from './overview-model.js'

/**
 * Health as words plus tone. `no-signal` reads "No update yet", the latest
 * Update age is always shown when there is one, and a stale age says so.
 */
export function HealthBadge({
  health,
  latestPublishedAt,
  now,
}: {
  health: Project['health']
  latestPublishedAt: number | null
  now: number
}) {
  const view = presentHealth(health, latestPublishedAt, now)
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <Badge tone={projectHealthTone(health)}>{view.label}</Badge>
      {view.ageLabel ? (
        <span
          className={
            view.stale
              ? 'text-warn-fg text-caption font-medium'
              : 'text-fg-muted text-caption'
          }
        >
          {view.stale
            ? `Stale: updated ${view.ageLabel}`
            : `Updated ${view.ageLabel}`}
        </span>
      ) : null}
      <span className="sr-only">{view.description}</span>
    </span>
  )
}
