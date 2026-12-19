import type { ReactNode } from 'react'
import { cn } from '../lib/utils'

export type PhoneStatusTone =
  | 'default'
  | 'secondary'
  | 'destructive'
  | 'outline'
  | 'info'
  | 'success'
  | 'warning'

const TONE_CLASS: Record<PhoneStatusTone, string> = {
  default: 'text-foreground',
  secondary: 'text-muted-foreground',
  outline: 'text-muted-foreground',
  destructive: 'text-destructive',
  info: 'text-info',
  success: 'text-success',
  warning: 'text-warning',
}

/**
 * A status inside a phone row's second line: coloured text, not a badge, in
 * the same colour the status badge uses on the desktop table.
 */
export function PhoneStatus({
  tone,
  children,
}: {
  tone: PhoneStatusTone
  children: ReactNode
}) {
  return (
    <span
      data-slot="phone-status"
      className={cn('font-medium', TONE_CLASS[tone])}
    >
      {children}
    </span>
  )
}

/** "PARTIALLY_PAID" → "Partially paid". */
export function statusText(status: string) {
  const words = status.toLowerCase().replace(/_/g, ' ').trim()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** A coloured status for a row definition's secondary line. */
export function phoneStatus(tone: PhoneStatusTone, text: string) {
  return <PhoneStatus tone={tone}>{text}</PhoneStatus>
}
