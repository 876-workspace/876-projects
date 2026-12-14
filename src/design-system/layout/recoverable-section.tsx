'use client'

import { useRouter } from 'next/navigation'
import { Component, startTransition, useTransition, type ReactNode } from 'react'

import { Callout } from '@/design-system/data/callout'
import { Button } from '@/design-system/primitives/button'

export function SectionUnavailable({
  title, children, onRetry,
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
      <Button type="button" size="sm" variant="outline"
        disabled={pending}
        onClick={() => run(() => {
          router.refresh()
          onRetry?.()
        })}
      >
        {pending ? 'Retrying…' : 'Try again'}
      </Button>
    </Callout>
  )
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
    const digest = typeof error === 'object' && error !== null && 'digest' in error
      ? error.digest
      : undefined
    if (typeof digest === 'string' && digest.startsWith('NEXT_')) throw error

    return <SectionUnavailable
      title={this.props.title}
      onRetry={() => startTransition(() => this.setState({ failure: null }))}
    />
  }
}
