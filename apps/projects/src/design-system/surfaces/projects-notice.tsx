import type { ReactNode } from 'react'
import { cn } from '@876/core/utils'

const TONE_CLASSES = {
  error: 'border-bad/30 bg-bad-soft text-fg',
  warning: 'border-warn/30 bg-warn-soft text-fg',
  info: 'border-info/30 bg-info-soft text-fg',
} as const

export type ProjectsNoticeTone = keyof typeof TONE_CLASSES

/**
 * Compact inline banner for partial failures on migrated routes. Replaces
 * the shared AppError banner where Projects owns the presentation.
 */
export function ProjectsNotice({
  title,
  description,
  tone = 'error',
  children,
}: {
  title: string
  description?: ReactNode
  tone?: ProjectsNoticeTone
  children?: ReactNode
}) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-2.5 rounded-[14px] border px-3.5 py-3',
        TONE_CLASSES[tone]
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'mt-1.5 size-1.5 shrink-0 rounded-full',
          tone === 'error' && 'bg-bad',
          tone === 'warning' && 'bg-warn',
          tone === 'info' && 'bg-info'
        )}
      />
      <div className="min-w-0">
        <p className="text-[12.5px] font-medium">{title}</p>
        {description ? (
          <p className="text-fg-muted mt-0.5 text-xs">{description}</p>
        ) : null}
        {children}
      </div>
    </div>
  )
}
