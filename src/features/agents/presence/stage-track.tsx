import { cn } from '@/lib/utils'
import type { PresenceStage } from './types'

const labels: Record<PresenceStage, string> = {
  planning: 'Planning',
  implementing: 'Implementing',
  verifying: 'Verifying',
  reviewing: 'Reviewing',
  blocked: 'Blocked',
  waiting: 'Waiting',
}

export function StageTrack({
  history,
  terminal,
  live = true,
}: {
  history: { stage: PresenceStage; at: string }[]
  terminal: boolean
  live?: boolean
}) {
  if (!history.length) return null
  const counts = new Map<PresenceStage, number>()
  return (
    <ol aria-label="Run stages" className="flex flex-wrap items-center gap-1.5">
      {history.map((entry, index) => {
        const count = (counts.get(entry.stage) ?? 0) + 1
        counts.set(entry.stage, count)
        const current = index === history.length - 1 && !terminal
        return (
          <li
            key={`${entry.at}-${index}`}
            className="flex items-center gap-1.5"
          >
            {index > 0 ? (
              <span aria-hidden className="text-fg-muted">
                →
              </span>
            ) : null}
            <span
              aria-current={current ? 'step' : undefined}
              className={cn(
                'rounded-full px-2 py-1 text-xs',
                current
                  ? 'bg-good-soft text-good font-semibold'
                  : 'bg-surface-2 text-fg-muted'
              )}
            >
              {labels[entry.stage]}
              {count > 1 ? ` ×${count}` : ''}
              {current ? (live ? ' · live' : ' · current') : ''}
            </span>
          </li>
        )
      })}
    </ol>
  )
}
