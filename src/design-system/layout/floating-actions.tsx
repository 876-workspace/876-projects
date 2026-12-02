'use client'

import * as React from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'

import { cn } from '@/lib/utils'
import {
  ArrowDownFromLine,
  ArrowUpFromLine,
  MoreHorizontalIcon,
  Plus,
  RefreshCw,
  Trash,
} from '@/components/ui/icons'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/design-system/overlays/dropdown-menu'

const ACTION_ICONS = {
  import: ArrowUpFromLine,
  export: ArrowDownFromLine,
  delete: Trash,
  refresh: RefreshCw,
} as const

export type DropdownActionIcon = keyof typeof ACTION_ICONS

export type DropdownAction = {
  label: string
  icon?: DropdownActionIcon
  onClick?: () => void
  /** Navigate to this URL when clicked (serializable — usable from server components). */
  href?: string
  /** Render a separator above this item. */
  separator?: boolean
  /** Render in destructive/red style. */
  destructive?: boolean
  /** Keep the action visible when its capability is not available yet. */
  disabled?: boolean
}

export type FloatingPrimaryAction = {
  /** Accessible name, such as "Add". The button shows only the icon. */
  label: string
  /** Defaults to a plus. */
  icon?: React.ReactNode
  href?: string
  onClick?: () => void
  disabled?: boolean
}

export type FloatingActionsProps = {
  primary?: FloatingPrimaryAction
  menu?: DropdownAction[]
  /** Accessible name of the `⋯` button. */
  menuLabel?: string
  className?: string
}

/**
 * The menu's popup: grows out of the capsule's top right corner, 180ms scale
 * and fade, a translucent raised surface with a 22 radius. Reduced motion
 * drops the animation.
 */
const MENU_CONTENT =
  'w-56 origin-top-right rounded-[22px] bg-raised/95 p-2 backdrop-blur-xl backdrop-saturate-150 duration-[180ms] data-open:zoom-in-90 data-closed:zoom-out-90 motion-reduce:animate-none motion-reduce:duration-0'
const MENU_ITEM =
  'h-11 gap-3 rounded-[14px] px-3 text-[15px] [&_svg]:size-5 [&_svg]:text-fg'

/**
 * A floating pill at the top right of a phone screen: one primary action as an
 * icon, and a `⋯` menu. It stays put while the page scrolls under it, and the
 * menu grows out of its corner. Phone only (it hides at `md` and up), so render
 * it beside the desktop buttons. It mounts on `document.body`, after hydration.
 *
 * With only one of `primary` and `menu` it is a single round button, and with
 * neither it renders nothing. Where it renders, a hidden in-flow marker is
 * drawn from the server render on, so the phone page column reserves its top
 * row before the capsule itself mounts.
 */
const subscribeNothing = () => () => {}

export function FloatingActions({
  primary,
  menu = [],
  menuLabel = 'More actions',
  className,
}: FloatingActionsProps) {
  const capsuleRef = React.useRef<HTMLDivElement>(null)
  // The capsule mounts on `document.body`. A page's own wrappers can make a
  // `position: fixed` child scroll with them (a container-query box, a
  // transform), and the capsule must stay put whatever it is rendered inside.
  const isClient = React.useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false
  )
  const hasMenu = menu.length > 0
  if (!primary && !hasMenu) return null

  const marker = (
    <span hidden aria-hidden="true" data-slot="floating-actions-marker" />
  )
  if (!isClient) return marker

  const primaryButton = primary ? (
    primary.href && !primary.disabled ? (
      <Link
        href={primary.href}
        aria-label={primary.label}
        className="ds-capsule-button"
      >
        {primary.icon ?? <Plus className="size-5" strokeWidth={2} />}
      </Link>
    ) : (
      <button
        type="button"
        aria-label={primary.label}
        disabled={primary.disabled}
        onClick={primary.onClick}
        className="ds-capsule-button"
      >
        {primary.icon ?? <Plus className="size-5" strokeWidth={2} />}
      </button>
    )
  ) : null

  const menuButton = hasMenu ? (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={menuLabel} className="ds-capsule-button">
        <MoreHorizontalIcon className="size-5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        anchor={capsuleRef}
        align="end"
        side="bottom"
        sideOffset={-48}
        className={MENU_CONTENT}
      >
        {menu.map((action) => {
          const Icon = action.icon ? ACTION_ICONS[action.icon] : null
          return (
            <React.Fragment key={action.label}>
              {action.separator ? <DropdownMenuSeparator /> : null}
              <DropdownMenuItem
                variant={action.destructive ? 'destructive' : 'default'}
                disabled={action.disabled}
                onClick={action.onClick}
                className={MENU_ITEM}
                render={
                  action.href && !action.disabled ? (
                    <Link href={action.href} />
                  ) : undefined
                }
              >
                {Icon ? <Icon /> : null}
                {action.label}
              </DropdownMenuItem>
            </React.Fragment>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  ) : null

  const single = !(primaryButton && menuButton)

  const capsule = createPortal(
    <div
      ref={capsuleRef}
      data-console-ds=""
      data-slot="floating-actions"
      data-single={single}
      className={cn('ds-capsule md:hidden', className)}
    >
      {primaryButton}
      {primaryButton && menuButton ? (
        <span aria-hidden="true" className="ds-capsule-divider" />
      ) : null}
      {menuButton}
    </div>,
    document.body
  )

  return (
    <>
      {marker}
      {capsule}
    </>
  )
}

export { ACTION_ICONS }
