'use client'

import type * as React from 'react'
import Link from 'next/link'

import { cn } from '@/lib/utils'
import { Lock, SearchIcon, SignalIcon, TriangleAlertIcon } from '@/components/ui/icons'
import { Button, buttonVariants } from '@/design-system/primitives/button'

/** The one action a state offers: a link or a button. */
export type StateAction = {
  label: string
  href?: string
  onSelect?: () => void
}

type StateProps = {
  slot: string
  role: 'status' | 'alert'
  icon: React.ReactNode
  title: React.ReactNode
  description?: React.ReactNode
  action?: StateAction
  /** The way to the other records, when the view leaves some out. */
  otherAction?: StateAction
  className?: string
}

/**
 * The frame every list state shares (D12): an icon tile, a title, one line
 * and at most one action, plus the way out of a view that leaves rows out.
 * Inside the list frame on medium and expanded; centred above the dock with a
 * full-width action on compact (`.ds-state`). It announces itself
 * (`role="status"`, errors `role="alert"`) and never moves focus.
 */
function ListState({
  slot,
  role,
  icon,
  title,
  description,
  action,
  otherAction,
  className,
}: StateProps) {
  return (
    <div
      data-console-ds=""
      data-slot={slot}
      role={role}
      className={cn('ds-state', className)}
    >
      <span aria-hidden="true" className="ds-state-icon">
        {icon}
      </span>
      <p className="ds-state-title">{title}</p>
      {description ? (
        <p className="ds-state-description">{description}</p>
      ) : null}
      {action ? <StateActionButton action={action} /> : null}
      {otherAction ? <StateActionButton action={otherAction} /> : null}
    </div>
  )
}

function StateActionButton({ action }: { action: StateAction }) {
  const className = cn(
    buttonVariants({ variant: 'outline' }),
    'ds-state-action'
  )
  if (action.href)
    return (
      <Link href={action.href} className={className}>
        {action.label}
      </Link>
    )
  return (
    <Button
      type="button"
      variant="outline"
      className="ds-state-action"
      onClick={action.onSelect}
    >
      {action.label}
    </Button>
  )
}

/** No records yet. */
export function EmptyState({
  icon,
  title,
  description,
  action,
  otherAction,
  className,
}: {
  icon?: React.ReactNode
  title: React.ReactNode
  description?: React.ReactNode
  action?: StateAction
  otherAction?: StateAction
  className?: string
}) {
  return (
    <ListState
      slot="empty-state"
      role="status"
      icon={icon ?? <SearchIcon />}
      title={title}
      description={description}
      action={action}
      otherAction={otherAction}
      className={className}
    />
  )
}

/** Filters or search matched nothing. */
export function NoResultsState({
  title = 'No matches',
  description = 'Nothing matches these filters.',
  onClear,
  className,
}: {
  title?: React.ReactNode
  description?: React.ReactNode
  onClear?: () => void
  className?: string
}) {
  return (
    <ListState
      slot="no-results-state"
      role="status"
      icon={<SearchIcon />}
      title={title}
      description={description}
      action={
        onClear ? { label: 'Clear filters', onSelect: onClear } : undefined
      }
      className={className}
    />
  )
}

/** A load failed: the safe message and Try again. */
export function ErrorState({
  title = 'This list could not be loaded',
  message,
  onRetry,
  className,
}: {
  title?: React.ReactNode
  message?: React.ReactNode
  onRetry?: () => void
  className?: string
}) {
  return (
    <ListState
      slot="error-state"
      role="alert"
      icon={<TriangleAlertIcon />}
      title={title}
      description={message}
      action={onRetry ? { label: 'Try again', onSelect: onRetry } : undefined}
      className={className}
    />
  )
}

/** The viewer lacks the permission for this section; no action would work. */
export function AccessState({
  section,
  contact = 'a Projects administrator',
  className,
}: {
  section: string
  contact?: string
  className?: string
}) {
  return (
    <ListState
      slot="access-state"
      role="status"
      icon={<Lock />}
      title={`You don't have access to ${section}`}
      description={`Ask ${contact} for access.`}
      className={className}
    />
  )
}

/** The first load failed because the device is offline. */
export function OfflineState({
  onRetry,
  className,
}: {
  onRetry?: () => void
  className?: string
}) {
  return (
    <ListState
      slot="offline-state"
      role="status"
      icon={<SignalIcon />}
      title="You're offline"
      description="Check your connection, then try again."
      action={onRetry ? { label: 'Try again', onSelect: onRetry } : undefined}
      className={className}
    />
  )
}
