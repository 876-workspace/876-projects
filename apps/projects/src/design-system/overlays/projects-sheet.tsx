import type { ComponentProps } from 'react'
import { cn } from '@876/core/utils'
import {
  Sheet as SharedSheet,
  SheetClose as SharedClose,
  SheetContent as SharedContent,
  SheetTitle as SharedTitle,
  SheetTrigger as SharedTrigger,
} from '@876/ui/sheet'

/**
 * Projects-styled sheet over shared Base UI mechanics. Used for mobile
 * panels (filters, details) where staying in page context matters.
 */
export function ProjectsSheet(props: ComponentProps<typeof SharedSheet>) {
  return <SharedSheet {...props} />
}

export function ProjectsSheetTrigger(
  props: ComponentProps<typeof SharedTrigger>
) {
  return <SharedTrigger {...props} />
}

export function ProjectsSheetClose(
  props: ComponentProps<typeof SharedClose>
) {
  return <SharedClose {...props} />
}

export function ProjectsSheetContent({
  className,
  overlayClassName,
  ...props
}: ComponentProps<typeof SharedContent>) {
  return (
    <SharedContent
      className={cn('border-line bg-surface text-fg', className)}
      overlayClassName={cn('bg-black/30', overlayClassName)}
      {...props}
    />
  )
}

export function ProjectsSheetTitle({
  className,
  ...props
}: ComponentProps<typeof SharedTitle>) {
  return (
    <SharedTitle
      className={cn('text-fg text-[13.5px] font-medium', className)}
      {...props}
    />
  )
}
