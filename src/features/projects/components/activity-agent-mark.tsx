import { AiBrandIcon } from '@/ai/branding/react/ai-brand-icon'
import { Terminal } from '@/components/ui/icons'
import { cn } from '@/lib/utils'

/**
 * Compact inline agent logo for activity history rows. Renders the resolved
 * harness or model provider brand SVG when known, and falls back to a neutral
 * terminal mark for unrecognized agents.
 */
export function ActivityAgentMark({
  iconKey,
  name,
  size = 14,
  className,
}: {
  iconKey: string | null | undefined
  name: string
  size?: 14 | 16
  className?: string
}) {
  return (
    <span
      data-slot="activity-agent-logo"
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 items-center justify-center align-text-bottom',
        className
      )}
    >
      {iconKey ? (
        <AiBrandIcon iconKey={iconKey} name={name} size={size} />
      ) : (
        <Terminal
          aria-hidden="true"
          className={cn(
            'text-fg-muted shrink-0',
            size === 16 ? 'size-4' : 'size-3.5'
          )}
        />
      )}
    </span>
  )
}
