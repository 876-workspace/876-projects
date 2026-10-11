import type { ComponentProps } from 'react'
import { cn } from '@876/core/utils'
import {
  DropdownMenuCheckboxItem as SharedCheckboxItem,
  DropdownMenuContent as SharedContent,
  DropdownMenuItem as SharedItem,
} from '@876/ui/dropdown-menu'

/**
 * Projects-styled dropdown menu parts over shared Base UI mechanics.
 * Behavior stays shared; every visible token is Projects-owned.
 */
export function ProjectsMenuContent({
  className,
  ...props
}: ComponentProps<typeof SharedContent>) {
  return (
    <SharedContent
      className={cn(
        'border-line bg-surface text-fg shadow-pop rounded-control min-w-52 p-1.5 ring-0',
        className
      )}
      {...props}
    />
  )
}

export function ProjectsMenuItem({
  className,
  ...props
}: ComponentProps<typeof SharedItem>) {
  return (
    <SharedItem
      className={cn(
        'text-fg focus:bg-surface-2 focus:text-fg h-8 cursor-pointer gap-2.5 rounded-lg px-2.5 text-xs',
        className
      )}
      {...props}
    />
  )
}

export function ProjectsMenuCheckboxItem({
  className,
  ...props
}: ComponentProps<typeof SharedCheckboxItem>) {
  return (
    <SharedCheckboxItem
      className={cn(
        'text-fg focus:bg-surface-2 focus:text-fg min-h-8 cursor-pointer gap-2.5 rounded-lg pr-2.5 pl-8 text-xs',
        className
      )}
      {...props}
    />
  )
}
