import type { TextareaHTMLAttributes } from 'react'
import { cn } from '@876/core/utils'

/**
 * Projects-native textarea: quiet border, small radius, compact text.
 */
export function ProjectsTextarea({
  className,
  ...props
}: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'className'> & {
  className?: string
}) {
  return (
    <textarea
      className={cn(
        'focus-visible:outline-info border-line bg-surface text-fg placeholder:text-fg-subtle min-h-20 w-full rounded-[9px] border px-2.5 py-2 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50',
        className
      )}
      {...props}
    />
  )
}
