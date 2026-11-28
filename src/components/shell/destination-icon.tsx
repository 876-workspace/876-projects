import type { ComponentProps } from 'react'

import { cn } from '@/lib/utils'

import type { Tone } from './destinations.js'

/**
 * A destination's solid icon tile: tone background, white glyph, 29px square,
 * 8px radius (Console D05). Used only in the Settings index, settings
 * navigation, and the phone account sheet — never in tables or main nav.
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
      className={cn('projects-destination-icon', className)}
      {...props}
    >
      {children}
    </span>
  )
}
