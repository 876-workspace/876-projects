import type { Ref, TextareaHTMLAttributes } from 'react'
import { cn } from '../../lib/utils.js'

/**
 * Projects-native textarea: white field, hairline, 10px radius.
 */
export function ProjectsTextarea({
  className,
  ref,
  ...props
}: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'className'> & {
  className?: string
  ref?: Ref<HTMLTextAreaElement>
}) {
  return (
    <textarea
      ref={ref}
      className={cn(
        'focus-visible:outline-info border-line-strong bg-surface text-fg placeholder:text-fg-subtle rounded-control text-small hover:border-fg-subtle/40 min-h-20 w-full min-w-0 border px-3 py-2.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-0 disabled:opacity-50',
        className
      )}
      {...props}
    />
  )
}
