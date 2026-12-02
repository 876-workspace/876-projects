import type * as React from 'react'

import { cn } from '@/lib/utils'

import type { ToneName } from './tone'

/**
 * A neutral outlined pill for a drill path or an applied filter: the label is
 * muted and the value is `fg`, with an optional count and an optional status
 * dot. The pressed chip inverts (`fg` fill, frame text). Renders a button, so
 * it can be pressed; `active` sets `aria-current`, and a toggling filter adds
 * its own `aria-pressed`.
 */
function FilterChip({
  label,
  active = false,
  count,
  tone,
  className,
  children,
  type = 'button',
  ...props
}: Omit<React.ComponentProps<'button'>, 'children'> & {
  /** What the chip filters by, shown muted before the value. */
  label?: React.ReactNode
  active?: boolean
  /** How many records the filter matches, shown after the value. */
  count?: number
  /** A status dot before the label, for a chip that filters by a status. */
  tone?: ToneName
  /** The chosen value. */
  children?: React.ReactNode
}) {
  return (
    <button
      type={type}
      data-slot="filter-chip"
      data-console-ds=""
      data-active={active ? 'true' : undefined}
      data-tone={tone}
      aria-current={active ? 'true' : undefined}
      className={cn(
        'group/chip border-line bg-raised text-small text-fg hover:bg-hover inline-flex h-(--console-control-sm) w-fit shrink-0 items-center gap-2 rounded-(--console-radius-pill) border px-3.5 whitespace-nowrap transition-[background-color,box-shadow,color] outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus) disabled:pointer-events-none disabled:opacity-50',
        'aria-pressed:bg-fg aria-pressed:text-frame aria-pressed:hover:bg-fg data-[active=true]:bg-fg data-[active=true]:text-frame data-[active=true]:hover:bg-fg aria-pressed:border-transparent data-[active=true]:border-transparent',
        className
      )}
      {...props}
    >
      {tone ? (
        <span
          aria-hidden="true"
          className="size-1.5 shrink-0 rounded-full bg-(--tone)"
        />
      ) : null}
      {label ? (
        <span className="text-fg-muted group-aria-pressed/chip:text-frame/70 group-data-[active=true]/chip:text-frame/70">
          {label}
        </span>
      ) : null}
      {children}
      {count !== undefined ? (
        <span className="text-fg-muted group-aria-pressed/chip:text-frame/70 group-data-[active=true]/chip:text-frame/70 tabular-nums">
          {count}
        </span>
      ) : null}
    </button>
  )
}

export { FilterChip }
