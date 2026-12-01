import Link from 'next/link'
import { Badge } from '@/design-system/primitives/badge'
import type { StatusTone } from '@/features/projects/status-tones'
import {
  formatShippedState,
  type ShippedState,
} from './release-helpers.js'

function shippedTone(state: ShippedState): StatusTone {
  if (state.kind === 'shipped') return 'positive'
  if (state.kind === 'staging') return 'info'
  return 'neutral'
}

export function ReleaseShippedPill({
  state,
  surface = 'issue',
}: {
  state?: ShippedState | null
  surface?: 'issue' | 'docs'
}) {
  if (!state) return null
  const label = formatShippedState(state, surface)
  const chip = <Badge tone={shippedTone(state)}>{label}</Badge>
  if (state.href) {
    return (
      <Link
        href={state.href}
        className="focus-visible:outline-info inline-flex rounded-full focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {chip}
      </Link>
    )
  }
  return chip
}
