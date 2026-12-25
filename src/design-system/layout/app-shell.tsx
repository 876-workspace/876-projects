'use client'

import { useState, type ComponentProps } from 'react'

import { cn } from '@/lib/utils'
import { SidebarProvider } from '@/components/ui/components/sidebar'

import {
  CONSOLE_SIDEBAR_COOKIE,
  CONSOLE_SIDEBAR_COOKIE_MAX_AGE,
} from '@/design-system/layout/sidebar-cookie'

/**
 * The whole app is one `frame` plane: sidebar and page share it with no
 * divider and no top bar. `SidebarProvider` stays the owner of the expanded or
 * collapsed state, so only the surface around it is Console's.
 *
 * On compact the document scrolls (D07), so the browser's address bar can
 * collapse: the frame, column and row drop their fixed height and clipping,
 * and the dock and top bar are `position: fixed`. Medium and expanded keep
 * the fixed frame with `<main>` as the scroller.
 */
function AppShell({
  defaultOpen = true,
  className,
  ...props
}: Omit<ComponentProps<typeof SidebarProvider>, 'open' | 'onOpenChange'>) {
  const [open, setOpen] = useState(defaultOpen)

  return (
    <SidebarProvider
      data-console-ds=""
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        document.cookie = `${CONSOLE_SIDEBAR_COOKIE}=${next}; path=/; max-age=${CONSOLE_SIDEBAR_COOKIE_MAX_AGE}; samesite=lax`
      }}
      className={cn(
        'bg-frame text-fg h-svh min-h-0 overflow-hidden',
        'compact:h-auto compact:min-h-dvh compact:overflow-visible',
        className
      )}
      {...props}
    />
  )
}

/** Where the route-composed sidebar mounts. It adds no box of its own. */
function AppShellSidebarArea({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="app-shell-sidebar-area"
      data-console-ds=""
      className={cn('contents', className)}
      {...props}
    />
  )
}

/** The column beside the sidebar. `min-w-0` lets a widget rail sit at its right. */
function AppShellContent({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="app-shell-content"
      data-console-ds=""
      className={cn(
        'flex h-svh min-h-0 min-w-0 flex-1 flex-col overflow-hidden',
        'compact:h-auto compact:overflow-visible',
        className
      )}
      {...props}
    />
  )
}

/** The row holding the page column and the optional right-hand widget rail. */
function AppShellBody({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="app-shell-body"
      data-console-ds=""
      className={cn(
        'flex min-h-0 min-w-0 flex-1 flex-row overflow-hidden',
        'compact:overflow-visible',
        className
      )}
      {...props}
    />
  )
}

/**
 * The page column, and the scroller on medium and expanded. It is positioned so
 * absolutely placed descendants, such as sr-only labels, stay inside the
 * scroller instead of extending the document and giving the page a second
 * scrollbar. The insets come
 * from the layout tokens: 32 on desktop, 16 on a phone, where the top is the
 * top bar's in-flow reserve and the bottom clears the dock.
 */
function AppShellMain({ className, ...props }: ComponentProps<'main'>) {
  return (
    <main
      data-console-main=""
      data-slot="app-shell-main"
      data-console-ds=""
      className={cn(
        'relative min-h-0 min-w-0 flex-1 overflow-y-auto',
        'pt-[var(--console-page-pad-top)] pr-[var(--console-page-pad-right)] pb-[var(--console-page-pad-bottom)] pl-[var(--console-page-pad-left)]',
        'compact:overflow-x-clip compact:overflow-y-visible compact:pt-0 compact:pb-(--console-dock-clearance)',
        className
      )}
      {...props}
    />
  )
}

export {
  AppShell,
  AppShellSidebarArea,
  AppShellContent,
  AppShellBody,
  AppShellMain,
}
