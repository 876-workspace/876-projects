'use client'

import * as React from 'react'
import Link from 'next/link'

import { MoreHorizontalIcon } from '@/components/ui/icons'
import { Button, buttonVariants } from '@/design-system/primitives/button'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/design-system/overlays/tooltip'

import { useResolvedActions, useRunAction } from '../actions/action-commands'
import { ActionMenu } from '../actions/action-menu'
import {
  PhoneActionsAnchor,
  usePublishPhoneActions,
} from '../actions/phone-actions'
import { placeActions } from '../actions/place-actions'
import type { PageAction } from '../actions/types'
import { useSizeClass } from '../environment/use-size-class'

/**
 * The header's actions. On medium and expanded: `extra` (a control such as
 * the layout switcher), outline secondaries, the charcoal primary and the
 * `⋯` menu. On compact nothing renders in the page; the actions go to the
 * phone top bar's capsule, and a hidden anchor marks where they were
 * declared, so the innermost header wins.
 */
export function PageHeaderActions({
  actions,
  status,
  extra,
}: {
  actions: readonly PageAction[]
  /** A small node for the phone capsule, such as a usage ring. */
  status?: React.ReactNode
  /** Desktop-only control before the buttons (the layout switcher). */
  extra?: React.ReactNode
}) {
  const size = useSizeClass()
  const compact = size === 'compact'
  const anchor = React.useRef<HTMLSpanElement>(null)
  usePublishPhoneActions(compact ? actions : null, {
    status: compact ? status : undefined,
    anchor,
  })
  const resolved = useResolvedActions(actions)

  if (compact) return <PhoneActionsAnchor ref={anchor} />

  const { primary, secondary, overflow } = placeActions(resolved, size)
  if (!extra && !primary && secondary.length === 0 && overflow.length === 0)
    return null
  return (
    <div data-slot="page-header-actions" className="ds-page-header-actions">
      {extra}
      {secondary.map((action) => (
        <ActionButton key={action.id} action={action} variant="outline" />
      ))}
      {primary ? <ActionButton action={primary} variant="default" /> : null}
      {overflow.length > 0 ? (
        <ActionMenu
          id="page.actions"
          actions={overflow}
          triggerClassName={buttonVariants({
            variant: 'outline',
            size: 'icon',
          })}
        >
          <MoreHorizontalIcon className="size-4" />
        </ActionMenu>
      ) : null}
    </div>
  )
}

function ActionButton({
  action,
  variant,
}: {
  action: PageAction
  variant: 'default' | 'outline'
}) {
  const run = useRunAction()

  const content = (
    <>
      {action.icon}
      {action.label}
    </>
  )
  const tone = action.tone === 'destructive' ? 'destructive' : variant
  if (action.kind === 'link' && !action.disabled)
    return (
      <Link
        href={action.href}
        data-action-id={action.id}
        className={buttonVariants({ variant: tone })}
      >
        {content}
      </Link>
    )
  const button = (
    <Button
      variant={tone}
      disabled={action.disabled}
      data-action-id={action.id}
      onClick={() => run(action)}
    >
      {content}
    </Button>
  )
  if (!action.disabled || !action.disabledReason) return button
  // A disabled button gets no pointer events; the tooltip sits on a wrapper.
  return (
    <Tooltip>
      <TooltipTrigger render={<span tabIndex={0} className="inline-flex" />}>
        {button}
      </TooltipTrigger>
      <TooltipContent>{action.disabledReason}</TooltipContent>
    </Tooltip>
  )
}
