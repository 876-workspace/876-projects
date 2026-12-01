'use client'

import * as React from 'react'

import { cn } from '@/lib/utils'

export type SegmentedControlOption<T extends string = string> = {
  value: T
  label: React.ReactNode
  /** Leading icon. With no `label` text it makes an icon-only segment. */
  icon?: React.ReactNode
  /** Accessible name; required for an icon-only segment. */
  ariaLabel?: string
  disabled?: boolean
}

export type SegmentedControlProps<T extends string = string> = {
  options: readonly SegmentedControlOption<T>[]
  value: T
  onValueChange: (value: T) => void
  /** Names the group for assistive technology. */
  ariaLabel: string
  className?: string
}

/**
 * Local-state segmented control: a filled track with a raised active segment
 * (`.ds-segmented`). For URL-driven switching use `ListViewSwitcher` or
 * `RouteTabs` with `variant="pill"`, which navigate instead.
 */
function SegmentedControl<T extends string = string>({
  options,
  value,
  onValueChange,
  ariaLabel,
  className,
}: SegmentedControlProps<T>) {
  return (
    <div
      data-console-ds
      data-slot="segmented-control"
      role="group"
      aria-label={ariaLabel}
      className={cn('ds-segmented', className)}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          disabled={option.disabled}
          aria-pressed={option.value === value}
          aria-label={option.ariaLabel}
          className="ds-segment gap-2 outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus) disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0"
          onClick={() => onValueChange(option.value)}
        >
          {option.icon}
          {option.label}
        </button>
      ))}
    </div>
  )
}

export { SegmentedControl }
