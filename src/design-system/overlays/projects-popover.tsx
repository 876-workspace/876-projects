import type { ComponentProps } from 'react'
import { cn } from '../../lib/utils.js'
import {
  Popover as SharedPopover,
  PopoverContent as SharedContent,
  PopoverTrigger as SharedTrigger,
} from '@/components/ui/components/popover'

/**
 * Projects-styled popover over shared Base UI mechanics. Behavior stays
 * shared; every visible token is Projects-owned.
 */
export function ProjectsPopover(props: ComponentProps<typeof SharedPopover>) {
  return <SharedPopover {...props} />
}

export function ProjectsPopoverTrigger(
  props: ComponentProps<typeof SharedTrigger>
) {
  return <SharedTrigger {...props} />
}

export function ProjectsPopoverContent({
  className,
  ...props
}: ComponentProps<typeof SharedContent>) {
  return (
    <SharedContent
      className={cn(
        'border-line bg-surface text-fg shadow-pop rounded-tile w-72 max-w-[calc(100vw-2rem)] border p-3 ring-0',
        className
      )}
      {...props}
    />
  )
}
