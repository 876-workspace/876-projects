'use client'

import * as React from 'react'
import Link from 'next/link'

import { Drawer, DrawerContent, DrawerTitle } from '../components/drawer'
import { Copy, ExternalLink } from '../icons'
import { cn } from '../lib/utils'
import type { PhoneRowAction } from './types'

const itemClass =
  'flex min-h-12 w-full items-center gap-3 rounded-lg px-3 text-left text-[15px] active:bg-accent/60 focus-visible:bg-accent/60 outline-none'

const toneClass: Record<NonNullable<PhoneRowAction['tone']>, string> = {
  default: '',
  primary: 'text-primary font-medium',
  destructive: 'text-destructive',
}

/**
 * A phone row's action sheet: Open, the row's own actions, and Copy link.
 * Opened from the row's More swipe action or a long press.
 */
export function PhoneRowActionSheet({
  open,
  onOpenChange,
  title,
  href,
  actions = [],
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: React.ReactNode
  /** The record's page; rows without one get no Open or Copy link. */
  href?: string
  actions?: PhoneRowAction[]
}) {
  const close = () => onOpenChange(false)
  const copyLink = async () => {
    close()
    if (
      !href ||
      typeof window === 'undefined' ||
      !navigator.clipboard?.writeText
    )
      return
    await navigator.clipboard.writeText(
      new URL(href, window.location.origin).toString()
    )
  }
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent
        aria-label="Record actions"
        className="rounded-t-2xl border-(--876-surface-border) bg-(--876-surface) pb-[max(1rem,env(safe-area-inset-bottom))]"
      >
        <DrawerTitle className="truncate px-5 pt-2 pb-1 text-base font-semibold">
          {title}
        </DrawerTitle>
        <div
          role="menu"
          aria-label="Record actions"
          className="flex flex-col px-2 pb-2"
        >
          {href ? (
            <Link
              role="menuitem"
              href={href}
              className={itemClass}
              onClick={close}
            >
              <ExternalLink aria-hidden className="size-5 shrink-0" />
              Open
            </Link>
          ) : null}
          {actions.map((action) => {
            const Icon = action.icon
            const content = (
              <>
                {Icon ? (
                  <Icon aria-hidden className="size-5 shrink-0" />
                ) : (
                  <span aria-hidden className="size-5 shrink-0" />
                )}
                {action.label}
              </>
            )
            const classes = cn(itemClass, toneClass[action.tone ?? 'default'])
            return action.href ? (
              <Link
                key={action.label}
                role="menuitem"
                href={action.href}
                className={classes}
                onClick={close}
              >
                {content}
              </Link>
            ) : (
              <button
                key={action.label}
                type="button"
                role="menuitem"
                className={classes}
                onClick={() => {
                  close()
                  action.onSelect?.()
                }}
              >
                {content}
              </button>
            )
          })}
          {href ? (
            <button
              type="button"
              role="menuitem"
              className={itemClass}
              onClick={() => void copyLink()}
            >
              <Copy aria-hidden className="size-5 shrink-0" />
              Copy link
            </button>
          ) : null}
        </div>
      </DrawerContent>
    </Drawer>
  )
}
