import { StatusChip } from '@/design-system/data/status-dot'
import type { ToneName } from '@/design-system/primitives/tone'

const TONES: Record<string, ToneName> = {
  active: 'positive',
  available: 'positive',
  live: 'positive',
  paid: 'positive',
  succeeded: 'positive',
  completed: 'positive',
  verified: 'positive',
  current: 'positive',
  released: 'positive',
  'on-track': 'positive',
  enabled: 'positive',
  trialing: 'info',
  trial: 'info',
  draft: 'info',
  candidate: 'info',
  'in-progress': 'info',
  'in-review': 'info',
  open: 'info',
  pending: 'warning',
  past_due: 'warning',
  unpaid: 'warning',
  incomplete: 'warning',
  suspended: 'warning',
  paused: 'warning',
  expiring: 'warning',
  partial: 'warning',
  'at-risk': 'warning',
  'needs-update': 'warning',
  canceled: 'negative',
  cancelled: 'negative',
  incomplete_expired: 'negative',
  blocked: 'negative',
  banned: 'negative',
  expired: 'negative',
  revoked: 'negative',
  failed: 'negative',
  missing: 'negative',
  'off-track': 'negative',
  rejected: 'negative',
}

/**
 * The tone a status takes. Statuses with no signal of their own (inactive,
 * disabled, archived) get no tone, so the pill stays neutral.
 */
export function statusTone(status: string): ToneName | undefined {
  return TONES[status.toLowerCase()]
}

/**
 * A status as the Console design system's pill: tinted by its tone, with a
 * solid dot (D06). Snake-case and hyphenated statuses read as words.
 */
export function StatusPill({
  status,
  label,
  tone: toneOverride,
  hideNormalOnPhone = false,
  className,
}: {
  status: string
  /** Overrides the text when the raw status is not what the reader should see. */
  label?: string
  /** Explicit semantic tone override. */
  tone?: ToneName
  /**
   * In a phone list row, say nothing for the normal state (D06): a status
   * with the positive tone (Active, Paid, Current…) is hidden below sm.
   */
  hideNormalOnPhone?: boolean
  className?: string
}) {
  const tone = toneOverride ?? statusTone(status)
  return (
    <StatusChip
      tone={tone ?? 'neutral'}
      hideNormalOnPhone={hideNormalOnPhone}
      className={className}
    >
      <span className="capitalize">
        {label ?? status.replaceAll('_', ' ').replaceAll('-', ' ')}
      </span>
    </StatusChip>
  )
}
