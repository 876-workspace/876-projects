import type { ComponentProps } from 'react'
import { cn } from '../../lib/utils.js'
import {
  DropdownMenuCheckboxItem as SharedCheckboxItem,
  DropdownMenuContent as SharedContent,
  DropdownMenuItem as SharedItem,
  DropdownMenuSubContent as SharedSubContent,
  DropdownMenuSubTrigger as SharedSubTrigger,
} from '@/components/ui/components/dropdown-menu'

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

/**
 * Base UI items activate through `onClick`. The DOM `onSelect` (text
 * selection) is omitted so a Radix-style `onSelect` handler — which never
 * fires on activation — fails to compile instead of silently doing nothing.
 */
export function ProjectsMenuItem({
  className,
  ...props
}: Omit<ComponentProps<typeof SharedItem>, 'onSelect'>) {
  return (
    <SharedItem
      className={cn(
        'text-fg-body focus:bg-hover focus:text-fg text-small min-h-9 cursor-pointer gap-2.5 rounded-sm px-2.5',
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
        'text-fg-body focus:bg-hover focus:text-fg text-small min-h-9 cursor-pointer gap-2.5 rounded-sm pr-2.5 pl-8',
        className
      )}
      {...props}
    />
  )
}

export function ProjectsMenuSubTrigger({
  className,
  ...props
}: ComponentProps<typeof SharedSubTrigger>) {
  return (
    <SharedSubTrigger
      className={cn(
        'text-fg-body focus:bg-hover focus:text-fg data-popup-open:bg-hover data-popup-open:text-fg text-small min-h-9 cursor-pointer gap-2.5 rounded-sm px-2.5',
        className
      )}
      {...props}
    />
  )
}

export function ProjectsMenuSubContent({
  className,
  ...props
}: ComponentProps<typeof SharedSubContent>) {
  return (
    <SharedSubContent
      className={cn(
        'border-line bg-surface text-fg shadow-pop rounded-control min-w-52 p-1.5 ring-0',
        className
      )}
      {...props}
    />
  )
}
