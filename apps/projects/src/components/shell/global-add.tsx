'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'

import { ExclamationCircleIcon, Folder, PlusIcon } from '@876/ui/icons'
import { DropdownMenu, DropdownMenuTrigger } from '@876/ui/dropdown-menu'
import { cn } from '@876/core/utils'

import {
  ProjectsMenuContent,
  ProjectsMenuItem,
} from '@/design-system/primitives/projects-menu'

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
      <ProjectsMenuContent
        align="end"
        side={touch ? 'top' : 'bottom'}
        sideOffset={touch ? 12 : 6}
        className={touch ? 'min-w-56 p-2' : 'min-w-44'}
      >
        {CREATE_ACTIONS.map((action) => {
          const Icon = action.icon
          return (
            <ProjectsMenuItem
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
                className={touch ? 'text-fg-muted !size-5' : 'text-fg-muted'}
              />
              {action.label}
            </ProjectsMenuItem>
          )
        })}
      </ProjectsMenuContent>
    </DropdownMenu>
  )
}

export function GlobalAdd() {
  return (
    <CreateMenuTrigger
      className={cn(
        'bg-primary text-primary-fg focus-visible:outline-info inline-flex items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2',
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
  const [hidden, setHidden] = useState(false)
  useEffect(() => {
    let previous = window.scrollY
    function onScroll() {
      const current = window.scrollY
      if (Math.abs(current - previous) < 8) return
      setHidden(current > 32 && current > previous)
      previous = current
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  return (
    <CreateMenuTrigger
      touch
      className={cn(
        'bg-primary text-primary-fg focus-visible:outline-info inline-flex items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2',
        'fixed right-4 bottom-[var(--projects-mobile-fab-bottom)] z-40',
        hidden && 'pointer-events-none invisible',
        'flex size-14 items-center justify-center rounded-full',
        'shadow-[0_8px_24px_-6px_rgb(0_0_0/0.35)] transition-transform duration-100 active:scale-95 sm:hidden'
      )}
    >
      <PlusIcon className="size-7" strokeWidth={2.5} />
    </CreateMenuTrigger>
  )
}
