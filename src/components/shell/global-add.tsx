'use client'

import Link from 'next/link'
import { usePrimaryAction } from './primary-action.js'
import { useEffect, useState } from 'react'

import { ExclamationCircleIcon, Folder, PlusIcon } from '@/components/ui/icons'
import { DropdownMenu, DropdownMenuTrigger } from '@/components/ui/components/dropdown-menu'
import { cn } from '../../lib/utils.js'

import {
  ProjectsMenuContent,
  ProjectsMenuItem,
} from '@/design-system/primitives/projects-menu'
import type { CreateAction } from '@/lib/auth/create-actions'

const CREATE_ACTION_ICONS: Record<string, typeof ExclamationCircleIcon> = {
  '/issues/new': ExclamationCircleIcon,
  '/projects/new': Folder,
}

function CreateMenuTrigger({
  className,
  children,
  actions,
  /**
   * The phone menu is the floating button's own menu: it sits directly above
   * the button it grew out of, with rows sized for a thumb rather than a
   * cursor. The topbar menu keeps the compact desktop shape.
   */
  touch = false,
}: {
  className?: string
  children: React.ReactNode
  actions: CreateAction[]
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
        {actions.map((action) => {
          const Icon = CREATE_ACTION_ICONS[action.href] ?? PlusIcon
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

export function GlobalAdd({ actions }: { actions: CreateAction[] }) {
  if (actions.length === 0) return null
  return (
    <CreateMenuTrigger
      actions={actions}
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

export function FloatingGlobalAdd({
  actions,
  enabled = true,
}: {
  actions: CreateAction[]
  enabled?: boolean
}) {
  const contextual = usePrimaryAction()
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
  if (contextual) {
    if (!contextual.action) return null
    return (
      <button
        type="button"
        aria-label={contextual.action.label}
        onClick={contextual.action.onPress}
        className="bg-primary text-primary-fg fixed right-4 bottom-[var(--projects-mobile-fab-bottom)] z-40 flex size-14 items-center justify-center rounded-full shadow-lg sm:hidden"
      >
        <PlusIcon aria-hidden="true" className="size-7" />
      </button>
    )
  }
  if (!enabled) return null
  if (actions.length === 0) return null
  return (
    <CreateMenuTrigger
      actions={actions}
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
