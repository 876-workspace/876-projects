import type { ComponentProps } from 'react'

import { cn } from '@/lib/utils'

import type { Tone } from './destinations'

/**
 * Solid tone backgrounds. Written out whole so Tailwind sees every class.
 * The glyph is white in both themes, as on an iPhone settings row.
 */
const TONE_BACKGROUND: Record<Tone, string> = {
  blue: 'bg-blue',
  violet: 'bg-violet',
  pink: 'bg-pink',
  green: 'bg-green',
  amber: 'bg-amber',
  teal: 'bg-teal',
  slate: 'bg-slate',
}

/**
 * A destination's solid icon tile: tone background, white glyph, 29px,
 * `rounded-icon` (D05). Navigation lists only; never in tables.
 *
 * A local tile rather than `IconTile`, whose tones are soft fills; when the
 * primitive gains a solid variant this can render it instead.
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
        'rounded-icon text-on-tone [&_svg]:text-on-tone! flex size-(--console-list-icon) shrink-0 items-center justify-center [&_svg]:size-[18px] [&_svg]:shrink-0',
        TONE_BACKGROUND[tone],
        className
      )}
      {...props}
    >
      {children}
    </span>
  )
}
