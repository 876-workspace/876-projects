'use client'

import { useState } from 'react'

import { cn } from '../lib/utils'

export type AppMarkSize = 'xs' | 'sm' | 'md' | 'lg'

/** Box and initial size per step: 16, 20, 24 and 36 px. */
const SIZE_CLASSES: Record<AppMarkSize, string> = {
  xs: 'size-4 rounded-sm text-[0.5rem]',
  sm: 'size-5 rounded-sm text-[0.625rem]',
  md: 'size-6 rounded-md text-xs',
  lg: 'size-9 rounded-lg text-sm',
}

/** First letter of an app name with a leading "876" stripped ("876 CRM" → "C"). */
export function appInitial(name: string): string {
  const stripped = name.replace(/^\s*876\s*/i, '').trim()
  return (stripped || name.trim()).charAt(0).toUpperCase()
}

/**
 * An app's logo as a rounded square, or a neutral tile with its initial when
 * it has no logo or the logo fails to load. The one way to show an app
 * visually: put the name beside it, or use `EntityLabel`.
 */
export function AppMark({
  name,
  logoUrl,
  size = 'md',
  className,
}: {
  name: string
  logoUrl?: string | null
  size?: AppMarkSize
  className?: string
}) {
  // Remember which address failed rather than a flag, so a new `logoUrl`
  // gets a fresh attempt without an effect to reset it.
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const sizeClass = SIZE_CLASSES[size]

  if (logoUrl && logoUrl !== failedSrc) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- app logos are arbitrary external URLs at small sizes; next/image optimization isn't warranted here
      <img
        src={logoUrl}
        alt=""
        onError={() => setFailedSrc(logoUrl)}
        className={cn('shrink-0 object-cover', sizeClass, className)}
      />
    )
  }

  return (
    <span
      aria-hidden="true"
      data-testid="app-mark-initial"
      className={cn(
        'bg-muted text-foreground inline-flex shrink-0 items-center justify-center font-medium',
        sizeClass,
        className
      )}
    >
      {appInitial(name)}
    </span>
  )
}
