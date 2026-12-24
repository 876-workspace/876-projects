'use client'

import { useParams, useRouter } from 'next/navigation'
import {
  Component,
  startTransition,
  useEffect,
  useEffectEvent,
  useTransition,
  type ReactNode,
} from 'react'

import { Callout } from '@/design-system/data/callout'
import { Skeleton } from '@/design-system/data/skeleton'
import { Button } from '@/design-system/primitives/button'
import { sendClientError } from '@/design-system/adaptive/pwa/client-error-report'
import { useConnectionRecovery } from '@/design-system/adaptive/pwa/use-connection-recovery'

export function SectionUnavailable({
  title,
  children,
  onRetry,
}: {
  title: string
  children?: ReactNode
  onRetry?: () => void
}) {
  const router = useRouter()
  const [pending, run] = useTransition()
  return (
    <Callout tone="negative" role="alert" label={title}>
      {children}
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() =>
          run(() => {
            router.refresh()
            onRetry?.()
          })
        }
      >
        {pending ? 'Retrying…' : 'Try again'}
      </Button>
    </Callout>
  )
}

/** A failed section: reconnects by itself when its connection dropped. */
function SectionFailure({
  title,
  error,
  onReset,
}: {
  title: string
  error: Error & { digest?: string }
  onReset: () => void
}) {
  const router = useRouter()
  const params = useParams()
  const report = useEffectEvent((failure: Error) =>
    sendClientError(failure, params ?? {})
  )
  useEffect(() => report(error), [error])
  const recovery = useConnectionRecovery(error, () =>
    startTransition(() => {
      router.refresh()
      onReset()
    })
  )
  if (recovery === 'reconnecting')
    return (
      <div role="status" aria-label="Reconnecting">
        <Skeleton className="h-14 w-full" />
      </div>
    )
  return <SectionUnavailable title={title} onRetry={onReset} />
}

type State = { failure: { error: unknown } | null }

export class RecoverableSection extends Component<
  { title: string; children: ReactNode },
  State
> {
  state: State = { failure: null }

  static getDerivedStateFromError(error: unknown): State {
    return { failure: { error } }
  }

  render() {
    const failure = this.state.failure
    if (!failure) return this.props.children
    const error = failure.error
    const digest =
      typeof error === 'object' && error !== null && 'digest' in error
        ? error.digest
        : undefined
    if (typeof digest === 'string' && digest.startsWith('NEXT_')) throw error

    return (
      <SectionFailure
        title={this.props.title}
        error={error instanceof Error ? error : new Error(String(error))}
        onReset={() => startTransition(() => this.setState({ failure: null }))}
      />
    )
  }
}
