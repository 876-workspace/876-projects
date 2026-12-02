import * as React from 'react'

import { cn } from '@/lib/utils'
import { Sparkles } from '@/components/ui/icons'

import type { ToneName } from '@/design-system/primitives/tone'

type CalloutProps = Omit<React.ComponentProps<'div'>, 'children' | 'title'> & {
  /** Small label above the body, with the icon. */
  label?: React.ReactNode
  /** Replaces the sparkle beside the label. */
  icon?: React.ReactNode
  /** An optional button, usually outlined. Pass a `Button`. */
  action?: React.ReactNode
  /** The notice's colour: amber by default, pink for a failure, blue for news. */
  tone?: ToneName
  /** `soft` is the tinted notice; `white` is the raised variant for cards. */
  variant?: 'soft' | 'white'
  children: React.ReactNode
}

/**
 * A notice inside a card: the tone's soft fill, radius 16, a 12px label in the
 * tone with an icon, a 14px body and an optional action.
 */
function Callout({
  label,
  icon,
  action,
  tone = 'amber',
  variant = 'soft',
  className,
  children,
  ...props
}: CalloutProps) {
  return (
    <div
      data-console-ds
      data-slot="callout"
      data-variant={variant}
      data-tone={tone}
      className={cn(
        'rounded-panel flex flex-col gap-2 p-4',
        variant === 'soft'
          ? 'bg-(--tone-soft)'
          : 'bg-raised border-line border',
        className
      )}
      {...props}
    >
      {label ? (
        <div className="text-caption flex items-center gap-1.5 font-medium text-(--tone-fg) [&_svg]:size-3.5 [&_svg]:shrink-0">
          {icon ?? <Sparkles aria-hidden />}
          {label}
        </div>
      ) : null}
      <div className="text-body text-fg">{children}</div>
      {action ? <div className="mt-1 flex">{action}</div> : null}
    </div>
  )
}

export { Callout, type CalloutProps }
