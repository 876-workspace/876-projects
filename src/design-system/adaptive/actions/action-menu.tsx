'use client'

import * as React from 'react'
import Link from 'next/link'

import {
  Overlay,
  OverlayMenuItem,
  OverlayMenuSeparator,
  OverlayTrigger,
} from '../overlay/overlay'
import { useRunAction } from './action-commands'
import { groupActions } from './place-actions'
import type { PageAction } from './types'

/** One menu row for a page action: icon, label, and the disabled reason under it. */
export function ActionMenuItem({ action }: { action: PageAction }) {
  const run = useRunAction()
  const reason = action.disabled ? action.disabledReason : undefined
  const label = reason ? (
    <span className="flex min-w-0 flex-col py-1.5">
      <span>{action.label}</span>
      <span className="text-small text-fg-muted">{reason}</span>
    </span>
  ) : (
    action.label
  )
  if (action.kind === 'link' && !action.disabled)
    return (
      <OverlayMenuItem
        icon={action.icon}
        destructive={action.tone === 'destructive'}
        data-action-id={action.id}
        render={<Link href={action.href} />}
      >
        {label}
      </OverlayMenuItem>
    )
  return (
    <OverlayMenuItem
      icon={action.icon}
      destructive={action.tone === 'destructive'}
      disabled={action.disabled}
      data-action-id={action.id}
      onClick={() => run(action)}
    >
      {label}
    </OverlayMenuItem>
  )
}

/**
 * The `⋯` button and its menu. Rows come in groups (`PageAction.group`), with
 * a hairline between groups. The menu grows from `anchor` when given (the
 * phone capsule), otherwise from the button.
 */
export function ActionMenu({
  id,
  actions,
  label = 'More actions',
  anchor,
  triggerClassName,
  children,
}: {
  id: string
  actions: readonly PageAction[]
  label?: string
  anchor?: React.RefObject<HTMLElement | null>
  triggerClassName?: string
  /** The button's content: the `⋯` icon. */
  children: React.ReactNode
}) {
  const [open, setOpen] = React.useState(false)
  const triggerRef = React.useRef<HTMLButtonElement>(null)
  if (actions.length === 0) return null
  const groups = groupActions(actions)
  return (
    <>
      <OverlayTrigger
        ref={triggerRef}
        open={open}
        haspopup="menu"
        aria-label={label}
        data-slot="action-menu-trigger"
        onClick={() => setOpen(true)}
        className={triggerClassName}
      >
        {children}
      </OverlayTrigger>
      <Overlay
        id={id}
        intent="menu"
        open={open}
        onOpenChange={setOpen}
        title={label}
        anchor={anchor ?? triggerRef}
      >
        {groups.map((group, index) => (
          <React.Fragment key={group[0]!.group ?? `group-${index}`}>
            {index > 0 ? <OverlayMenuSeparator /> : null}
            {group.map((action) => (
              <ActionMenuItem key={action.id} action={action} />
            ))}
          </React.Fragment>
        ))}
      </Overlay>
    </>
  )
}
