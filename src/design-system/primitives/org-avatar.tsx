'use client'

import { useState } from 'react'

import { cn } from '@/lib/utils'

type OrgAvatarSize = 'sm' | 'md' | 'lg'

const SIZE_CLASSES: Record<OrgAvatarSize, string> = {
  sm: 'size-7 rounded-(--console-radius-sm) text-[0.5625rem]',
  md: 'size-10 rounded-(--console-radius-control) text-caption',
  lg: 'size-12 rounded-(--console-radius-control) text-small',
}

/**
 * Deterministic tinted swatches picked by a stable hash of the org name so
 * each organization keeps a consistent color across the app. Each is a soft
 * tone fill with its matching text token, so both themes come from the tokens.
 */
const SWATCHES = [
  'bg-data-soft text-data-fg',
  'bg-warn-soft text-warn-fg',
  'bg-bad-soft text-bad-fg',
  'bg-good-soft text-good-fg',
]

function hashIndex(value: string, modulo: number): number {
  let hash = 0
  for (let i = 0; i < value.length; i++) {
    hash = (hash * 31 + value.charCodeAt(i)) | 0
  }
  return Math.abs(hash) % modulo
}

function initialsOf(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => word[0])
      .join('')
      .toUpperCase() || '—'
  )
}

/**
 * An organization's avatar. Renders the provided `src` image when available,
 * otherwise a deterministic tinted monogram derived from the name.
 *
 * A client component because logo URLs are arbitrary external addresses that
 * can 404 or refuse hotlinking — without an error boundary the page would
 * show a broken-image glyph, so a failed load falls back to the monogram.
 */
export function OrgAvatar({
  name,
  src,
  size = 'md',
  className,
}: {
  name?: string | null
  src?: string | null
  size?: OrgAvatarSize
  className?: string
}) {
  const displayName = name ?? '?'
  const sizeClass = SIZE_CLASSES[size]
  // Remember which address failed rather than a flag, so a new `src` gets a
  // fresh attempt without an effect to reset it.
  const [failedSrc, setFailedSrc] = useState<string | null>(null)

  if (src && src !== failedSrc) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- org logos are arbitrary external URLs at small sizes; next/image optimization isn't warranted here
      <img
        src={src}
        alt=""
        data-console-ds=""
        onError={() => setFailedSrc(src)}
        className={cn(
          'border-line shrink-0 border object-cover',
          sizeClass,
          className
        )}
      />
    )
  }

  const swatch = SWATCHES[hashIndex(displayName, SWATCHES.length)]

  return (
    <span
      aria-hidden="true"
      data-console-ds=""
      className={cn(
        'flex shrink-0 items-center justify-center font-medium tracking-tight',
        sizeClass,
        swatch,
        className
      )}
    >
      {initialsOf(displayName)}
    </span>
  )
}
