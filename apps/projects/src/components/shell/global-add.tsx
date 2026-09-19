'use client'

import Link from 'next/link'

import { buttonVariants } from '@876/ui/button'
import { ExclamationCircleIcon, Folder, PlusIcon } from '@876/ui/icons'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@876/ui/dropdown-menu'
import { cn } from '@876/ui/lib/utils'

const CREATE_ACTIONS = [
  { label: 'Issue', href: '/issues/new', icon: ExclamationCircleIcon },
  { label: 'Project', href: '/projects/new', icon: Folder },
]

function CreateMenuTrigger({
  className,
  children,
  /**
   * The phone menu is the floating button's own menu: it sits directly above
   * the button it grew out of, with rows sized for a thumb rather than a
   * cursor. The topbar menu keeps the compact desktop shape.
   */
  touch = false,
}: {
  className?: string
  children: React.ReactNode
  touch?: boolean
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label="Create new" className={className}>
        {children}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        side={touch ? 'top' : 'bottom'}
        sideOffset={touch ? 12 : 6}
        className={touch ? 'min-w-56 rounded-2xl p-2' : 'min-w-44'}
      >
        {CREATE_ACTIONS.map((action) => {
          const Icon = action.icon
          return (
            <DropdownMenuItem
              key={action.href}
              className={
                touch
                  ? 'gap-3 rounded-xl px-3 py-3 text-[0.9375rem] font-medium'
                  : undefined
              }
              render={<Link href={action.href} />}
            >
              <Icon
                aria-hidden="true"
                className={
                  touch
                    ? 'text-muted-foreground !size-5'
                    : 'text-muted-foreground'
                }
              />
              {action.label}
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function GlobalAdd() {
  return (
    <CreateMenuTrigger
      className={cn(
        buttonVariants({ variant: 'info', size: 'icon' }),
        // A filled button reads heavier than the ghost icons beside it, so it
        // is set a step smaller to sit level with them optically.
        'h-7 w-7 rounded-lg shadow-sm'
      )}
    >
      <PlusIcon className="size-3.5" strokeWidth={2.5} />
    </CreateMenuTrigger>
  )
}

export function FloatingGlobalAdd() {
  return (
    <CreateMenuTrigger
      touch
      className={cn(
        buttonVariants({ variant: 'info', size: 'icon' }),
        // Clears the tab bar rather than resting on it: the bar is 3.75rem of
        // pill plus its own bottom inset (at least 0.75rem), and the button
        // sits a further 0.875rem above that so the two read as separate
        // controls. Matching the inset expression keeps the gap identical on a
        // device with a home indicator.
        'fixed right-4 bottom-[calc(3.75rem+0.875rem+max(0.75rem,env(safe-area-inset-bottom)))] z-40',
        'flex size-14 items-center justify-center rounded-full',
        'shadow-[0_8px_24px_-6px_rgb(0_0_0/0.35)] transition-transform duration-100 active:scale-95 sm:hidden'
      )}
    >
      <PlusIcon className="size-7" strokeWidth={2.5} />
    </CreateMenuTrigger>
  )
}
