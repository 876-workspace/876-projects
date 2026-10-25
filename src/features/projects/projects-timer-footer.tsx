'use client'

import { TimerControl } from '@/features/time/ui/timer-control'

export type ProjectsTimerFooterProps = {
  startedAt: number | null
  contextLabel?: string | null
  note?: string | null
  onStart: () => void
  onStop: () => void
  onDiscard: () => void
}

export function ProjectsTimerFooter({
  startedAt,
  contextLabel,
  note,
  onStart,
  onStop,
  onDiscard,
}: ProjectsTimerFooterProps) {
  return (
    <div className="border-t px-3 py-3" data-projects-timer-footer>
      <TimerControl
        variant="sidebar"
        timer={
          startedAt === null
            ? null
            : { startedAt, contextLabel: contextLabel ?? undefined, note: note ?? undefined }
        }
        onStart={onStart}
        onStop={onStop}
        onDiscard={onDiscard}
      />
    </div>
  )
}
