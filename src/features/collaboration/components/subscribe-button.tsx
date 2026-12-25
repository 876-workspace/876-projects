'use client'

import { Spinner } from '@/components/ui/components/spinner'
import { Button } from '@/design-system/primitives/button'
import { useEffect, useState } from 'react'
import { subscriptionsClient } from '@/lib/client/collaboration'
import { DropdownMenuItem } from '@/design-system/overlays/dropdown-menu'

type SubscribeButtonProps = {
  subjectType: 'project' | 'work-item'
  subjectId: string
  menuItem?: boolean
  className?: string
}

type State =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; subscribed: boolean }

/**
 * Personal Subscribe/Unsubscribe control for an Issue or Project.
 *
 * Loads the acting user's subscription, shows it as visible text and updates only after the service confirms. An unsubscribe sticks against
 * later automatic follows.
 */
export function SubscribeButton({
  subjectType,
  subjectId,
  menuItem = false,
  className,
}: SubscribeButtonProps) {
  const [state, setState] = useState<State>({ status: 'loading' })
  const [pending, setPending] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    setState({ status: 'loading' })
    void subscriptionsClient.get(subjectType, subjectId).then((result) => {
      if (!current) return
      setState(
        result.error || !result.data
          ? {
              status: 'error',
              message:
                result.error?.message ?? 'Subscription could not be loaded.',
            }
          : { status: 'ready', subscribed: result.data.subscribed }
      )
    })
    return () => {
      current = false
    }
  }, [subjectType, subjectId])

  async function toggle() {
    if (state.status !== 'ready' || pending) return
    setPending(true)
    setActionError(null)
    const result = await subscriptionsClient.set(
      subjectType,
      subjectId,
      !state.subscribed
    )
    setPending(false)
    if (result.error || !result.data) {
      setActionError(
        result.error?.message ?? 'The subscription could not be updated.'
      )
      return
    }
    setState({ status: 'ready', subscribed: result.data.subscribed })
  }

  const subscribed = state.status === 'ready' && state.subscribed
  const waiting = state.status === 'loading' || pending
  const label =
    state.status === 'error'
      ? 'Subscription unavailable'
      : subscribed
        ? 'Unsubscribe'
        : 'Subscribe'
  const error = state.status === 'error' ? state.message : actionError

  if (menuItem)
    return (
      <DropdownMenuItem
        disabled={state.status !== 'ready' || pending}
        onClick={() => void toggle()}
        className={className}
      >
        {waiting ? <Spinner decorative /> : null}
        {actionError ?? label}
      </DropdownMenuItem>
    )

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <Button
        type="button"
        variant="secondary"
        loading={waiting}
        disabled={state.status !== 'ready'}
        onClick={() => void toggle()}
        className={className}
      >
        {label}
      </Button>
      {state.status === 'ready' ? (
        <span role="status" className="text-fg-muted text-caption">
          {subscribed ? 'You are subscribed' : 'You are not subscribed'}
        </span>
      ) : null}
      {error ? (
        <span role="alert" className="text-bad text-caption">
          {error}
        </span>
      ) : null}
    </span>
  )
}
