'use client'

import { cn } from '../../lib/utils.js'

/**
 * Projects-native switch: accent blue when on, neutral track grey when off,
 * white `on-tone` thumb in both themes (D02/P1).
 */
export function ProjectsSwitch({
  checked,
  disabled,
  onCheckedChange,
  ...props
}: {
  checked: boolean
  disabled?: boolean
  onCheckedChange?: (checked: boolean) => void
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onChange'>) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onCheckedChange?.(!checked)}
      className={cn(
        'relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--projects-focus) disabled:cursor-not-allowed disabled:opacity-50',
        checked ? 'bg-accent-solid' : 'bg-track'
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className={cn(
          'bg-on-tone shadow-control pointer-events-none block size-4 rounded-full transition-transform',
          checked ? 'translate-x-4.5' : 'translate-x-0.5'
        )}
      />
    </button>
  )
}
