import { CLOUD_AGENT_ICON_KEY } from '@876/projects/shared/ai-branding/identity'
import { resolveBrandIcon } from '@876/projects/shared/ai-branding/resolver'
import { AiBrandIcon } from '@/ai/branding/react/ai-brand-icon'
import { Terminal } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import { UNKNOWN_HARNESS } from './identity'

const TERMINAL_SIZE = {
  14: 'size-3.5',
  16: 'size-4',
  20: 'size-5',
} as const

/**
 * Harness logo mark with the harness name as accessible label and tooltip.
 * An unknown harness falls back to the generic terminal icon while keeping
 * its raw name in `aria-label` and `title`.
 */
export function HarnessMark({
  iconKey,
  name,
  size = 14,
  className,
}: {
  iconKey: string | null | undefined
  name: string | null | undefined
  size?: 14 | 16 | 20
  className?: string
}) {
  const label = name?.trim() || UNKNOWN_HARNESS
  const drawable =
    iconKey && (iconKey === CLOUD_AGENT_ICON_KEY || resolveBrandIcon(iconKey))
  return (
    <span
      role="img"
      data-testid="harness-mark"
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex shrink-0 items-center justify-center align-middle',
        className
      )}
    >
      {drawable ? (
        <AiBrandIcon iconKey={iconKey} name={label} size={size} />
      ) : (
        <Terminal
          aria-hidden
          data-testid="harness-mark-fallback"
          className={cn(TERMINAL_SIZE[size], 'shrink-0')}
        />
      )}
    </span>
  )
}
