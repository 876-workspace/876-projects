import type { ReactNode } from 'react'
import { Badge, type BadgeTone } from '@/components/affect/badge'

export type FleetTone = 'neutral' | 'info' | 'good' | 'warn' | 'bad'

const TONES: Record<FleetTone, BadgeTone> = {
  neutral: 'neutral',
  info: 'info',
  good: 'success',
  warn: 'warning',
  bad: 'danger',
}

/** The one status pill for machines, agents and quota: an affectUI Badge on Projects tokens. */
export function FleetBadge({
  tone = 'neutral',
  live,
  dot,
  title,
  children,
  ...rest
}: {
  tone?: FleetTone
  live?: boolean
  dot?: boolean
  title?: string
  children: ReactNode
  'data-testid'?: string
}) {
  return (
    <Badge tone={TONES[tone]} live={live} dot={dot} title={title} {...rest}>
      {children}
    </Badge>
  )
}
