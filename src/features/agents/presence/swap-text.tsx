'use client'

import { useState } from 'react'

import { cn } from '@/lib/utils'

/**
 * Text that slides in when it changes, and never on first draw. Movement then
 * always means that something happened.
 */
export function SwapText({
  value,
  className,
}: {
  value: string | number
  className?: string
}) {
  const [held, setHeld] = useState(value)
  const [changed, setChanged] = useState(false)
  if (held !== value) {
    setHeld(value)
    setChanged(true)
  }
  return (
    <span
      key={value}
      className={cn('inline-block', changed && 'live-delivery-swap', className)}
    >
      {value}
    </span>
  )
}
