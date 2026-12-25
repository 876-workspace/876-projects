import type { ComponentProps } from 'react'

import { cn } from '@/lib/utils'

import type { Tone } from './destinations'

/**
 * Tone text colours. Written out whole so Tailwind sees every class.
 */
const TONE_COLOUR: Record<Tone, string> = {
  blue: 'text-blue',
  violet: 'text-violet',
  pink: 'text-pink',
  green: 'text-green',
  amber: 'text-amber',
  teal: 'text-teal',
  slate: 'text-slate',
}

/**
 * A destination's line icon in its tone, in a 29px box so row text lines up.
 * Navigation lists only; never in tables.
 */
export function DestinationIcon({
  tone,
  className,
  children,
  ...props
}: ComponentProps<'span'> & { tone: Tone }) {
  return (
    <span
      aria-hidden="true"
      data-slot="destination-icon"
      data-tone={tone}
      className={cn(
        'flex size-(--console-list-icon) shrink-0 items-center justify-center [&_svg]:size-5 [&_svg]:text-current [&_svg]:shrink-0',
        TONE_COLOUR[tone],
        className
      )}
      {...props}
    >
      {children}
    </span>
  )
}
