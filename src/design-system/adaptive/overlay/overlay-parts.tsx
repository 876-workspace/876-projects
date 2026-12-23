'use client'

import * as React from 'react'
import { Menu as MenuPrimitive } from '@base-ui/react/menu'

import { cn } from '@/lib/utils'
import { Loader2Icon, XIcon } from '@/components/ui/icons'
import { Button } from '@/design-system/primitives/button'

import type { OverlayHeaderAction, OverlaySubmit } from './types'

/** The round × at the left of a sheet's header. */
export function OverlayCloseButton({
  render,
  label = 'Close',
}: {
  /** The presentation's own Close primitive, so focus and dismissal stay Base UI's. */
  render: (props: React.ComponentProps<'button'>) => React.ReactElement
  label?: string
}) {
  return render({
    'aria-label': label,
    className: 'ds-overlay-close',
    children: <XIcon aria-hidden="true" />,
  })
}

/** The grouped capsule at the right of a sheet's or popover's header (refresh, info). */
export function OverlayHeaderCapsule({
  actions,
}: {
  actions: readonly OverlayHeaderAction[]
}) {
  if (actions.length === 0) return null
  return (
    <div
      data-slot="overlay-header-actions"
      data-single={actions.length === 1 || undefined}
      className="ds-overlay-capsule"
    >
      {actions.map((action, index) => {
        return (
          <React.Fragment key={action.id}>
            {index > 0 ? (
              <span aria-hidden="true" className="ds-overlay-capsule-divider" />
            ) : null}
            <button
              type="button"
              aria-label={action.label}
              aria-busy={action.busy || undefined}
              aria-disabled={action.busy || undefined}
              aria-expanded={action.pressed}
              onClick={action.busy ? undefined : action.onSelect}
              className={cn(
                'ds-overlay-capsule-button',
                action.busy &&
                  '[&_svg]:animate-spin motion-reduce:[&_svg]:animate-none'
              )}
            >
              {action.icon}
            </button>
          </React.Fragment>
        )
      })}
    </div>
  )
}

/**
 * Header anatomy of sheets and full-screen overlays: a leading control at the
 * left (× or Cancel), the title centred, trailing controls at the right.
 */
export function OverlayHeader({
  leading,
  title,
  trailing,
  grabber = false,
  className,
}: {
  leading?: React.ReactNode
  title: React.ReactNode
  trailing?: React.ReactNode
  grabber?: boolean
  className?: string
}) {
  return (
    <header
      data-slot="overlay-header"
      className={cn('ds-overlay-header', className)}
    >
      {grabber ? (
        <span
          aria-hidden="true"
          data-slot="overlay-grabber"
          className="ds-overlay-grabber"
        />
      ) : null}
      <div className="ds-overlay-header-leading">{leading}</div>
      <div className="ds-overlay-header-title">{title}</div>
      <div className="ds-overlay-header-trailing">{trailing}</div>
    </header>
  )
}

export function OverlayBody({
  className,
  ...props
}: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="overlay-body"
      className={cn('ds-overlay-body', className)}
      {...props}
    />
  )
}

export function OverlayFooter({
  className,
  ...props
}: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="overlay-footer"
      className={cn('ds-overlay-footer', className)}
      {...props}
    />
  )
}

/** The overlay's main button (`OverlaySubmit`). */
export function OverlaySubmitButton({
  submit,
  className,
}: {
  submit: OverlaySubmit
  className?: string
}) {
  return (
    <Button
      type={submit.form ? 'submit' : 'button'}
      form={submit.form}
      variant={submit.destructive ? 'destructive' : 'default'}
      disabled={submit.disabled || submit.pending}
      aria-busy={submit.pending || undefined}
      onClick={submit.onSelect}
      data-slot="overlay-submit"
      className={className}
    >
      {submit.pending ? (
        <Loader2Icon aria-hidden="true" className="size-4 animate-spin" />
      ) : null}
      {submit.label}
    </Button>
  )
}

/**
 * Skeleton rows in the shape of a list, for async content (O8). Pass it as
 * `loading`, or render it while your own data loads.
 */
export function OverlaySkeleton({
  rows = 4,
  label = 'Loading',
}: {
  rows?: number
  label?: string
}) {
  return (
    <div
      role="status"
      aria-label={label}
      data-slot="overlay-skeleton"
      className="ds-overlay-skeleton"
    >
      {Array.from({ length: rows }, (_, index) => (
        <span
          key={index}
          aria-hidden="true"
          className="ds-overlay-skeleton-row"
        />
      ))}
    </div>
  )
}

/**
 * A row of a `menu` overlay: 44px, an optional icon, pink when destructive.
 * Pass `href` and a `render` of a link to navigate.
 */
export function OverlayMenuItem({
  icon,
  destructive = false,
  className,
  children,
  ...props
}: MenuPrimitive.Item.Props & {
  icon?: React.ReactElement
  destructive?: boolean
}) {
  return (
    <MenuPrimitive.Item
      data-slot="overlay-menu-item"
      data-destructive={destructive || undefined}
      className={cn('ds-overlay-menu-item', className)}
      {...props}
    >
      {icon}
      {children}
    </MenuPrimitive.Item>
  )
}

export function OverlayMenuSeparator({
  className,
  ...props
}: MenuPrimitive.Separator.Props) {
  return (
    <MenuPrimitive.Separator
      data-slot="overlay-menu-separator"
      className={cn('ds-overlay-menu-separator', className)}
      {...props}
    />
  )
}

/** Shared trigger semantics: a button that says what it opens and whether it is open. */
export function OverlayTrigger({
  open,
  haspopup = 'dialog',
  type = 'button',
  ...props
}: React.ComponentProps<'button'> & {
  open: boolean
  haspopup?: 'dialog' | 'menu' | 'listbox'
}) {
  return (
    <button
      type={type}
      aria-haspopup={haspopup}
      aria-expanded={open}
      data-slot="overlay-trigger"
      {...props}
    />
  )
}
