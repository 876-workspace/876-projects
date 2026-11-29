import type { LabelHTMLAttributes } from 'react'
import { cn } from '../../lib/utils.js'

/**
 * Projects-native field label. Pair with Projects inputs.
 */
export function ProjectsFieldLabel({
  className,
  ...props
}: Omit<LabelHTMLAttributes<HTMLLabelElement>, 'className'> & {
  className?: string
}) {
  return (
    <label
      className={cn('text-fg text-small block font-medium', className)}
      {...props}
    />
  )
}
