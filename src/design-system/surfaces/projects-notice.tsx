import type { ReactNode } from 'react'
import { cn } from '../../lib/utils.js'
import type { ToneName } from '../primitives/tone.js'

const LEGACY_TONES = {
  error: 'negative',
  warning: 'warning',
  info: 'info',
} as const satisfies Record<string, ToneName>

export type ProjectsNoticeTone = keyof typeof LEGACY_TONES | ToneName

/**
 * Compact inline banner for notices and partial failures. Coloured through
 * the apps theme `[data-tone]` recipe (D06).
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
  const dataTone: ToneName =
    tone in LEGACY_TONES
      ? LEGACY_TONES[tone as keyof typeof LEGACY_TONES]
      : (tone as ToneName)

  return (
    <div
      data-tone={dataTone}
      role={tone === 'error' || tone === 'negative' ? 'alert' : 'status'}
      className={cn(
        'rounded-panel flex min-w-0 items-start gap-2.5 border border-(--tone-line) bg-(--tone-soft) px-3.5 py-2.5 text-fg'
      )}
    >
      <span
        aria-hidden="true"
        className="mt-1.5 size-1.5 shrink-0 rounded-full bg-(--tone)"
      />
      <div className="min-w-0">
        <p className="text-small font-medium text-(--tone-fg)">{title}</p>
        {description ? (
          <p className="text-fg-body text-caption mt-0.5 break-words">
            {description}
          </p>
        ) : null}
        {children}
      </div>
    </div>
  )
}
