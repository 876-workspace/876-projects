import type { InputHTMLAttributes, Ref } from 'react'
import { cn } from '../../lib/utils.js'

/**
 * Projects-native text input: 34px white field, hairline, 10px radius.
 * Renders a search field variant with an icon slot when `icon` is set.
 */
export function ProjectsInput({
  className,
  icon,
  ref,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'className'> & {
  className?: string
  icon?: React.ReactNode
  ref?: Ref<HTMLInputElement>
}) {
  const input = (
    <input
      ref={ref}
      className={cn(
        'focus-visible:outline-info border-line-strong bg-surface text-fg placeholder:text-fg-subtle rounded-control text-small hover:border-fg-subtle/40 h-control w-full min-w-0 border px-3 transition-colors focus-visible:outline-2 focus-visible:outline-offset-0 disabled:opacity-50',
        icon && 'pr-8',
        className
      )}
      {...props}
    />
  )
  if (!icon) return input
  return (
    <span className="relative inline-flex w-full items-center">
      {input}
      <span
        aria-hidden="true"
        className="text-fg-muted pointer-events-none absolute right-2.5 [&_svg]:size-3.5"
      >
        {icon}
      </span>
    </span>
  )
}
