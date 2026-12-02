'use client'

import { Avatar, AvatarFallback, AvatarImage } from './avatar'
import { cn } from '@/lib/utils'

const AVATAR_COLORS = [
  'bg-data-soft text-data-fg',
  'bg-good-soft text-good-fg',
  'bg-warn-soft text-warn-fg',
  'bg-bad-soft text-bad-fg',
  'bg-filled text-fg-body',
]

function initialsOf(name: string): string {
  return (
    name
      .split(' ')
      .filter(Boolean)
      .map((part) => part[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || '?'
  )
}

function avatarColor(name: string): string {
  let hash = 0
  for (let index = 0; index < name.length; index++) {
    hash = (hash * 31 + name.charCodeAt(index)) | 0
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length]!
}

/**
 * Avatar for a customer or member: their picture when one exists, otherwise a
 * monogram with a deterministic tint derived from a hash of their name, so the
 * same person keeps the same color everywhere.
 *
 * `src` is optional because most parties in the registry are hand-entered and
 * have no picture at all. The monogram is the fallback in both senses — it is
 * what renders with no `src`, and what Base UI swaps back to if the image
 * fails to load.
 */
export function CustomerAvatar({
  name,
  src,
  size = 'sm',
  shape,
  className,
}: {
  name: string
  /** Picture URL. Falls back to the monogram when absent or broken. */
  src?: string | null
  /** `sm` is the 36px list avatar, `lg` the 56px (64px from `sm` up) header one. */
  size?: 'sm' | 'lg'
  /** 'circle' (the default) for individuals, 'square' or 'rounded' for business entities. */
  shape?: 'circle' | 'square' | 'rounded'
  className?: string
}) {
  const colorClass = avatarColor(name)
  const initials = initialsOf(name)

  const isSquare = shape === 'square' || shape === 'rounded'

  if (size === 'lg') {
    const radiusClass = isSquare
      ? 'rounded-(--console-radius-panel) after:rounded-(--console-radius-panel)'
      : 'rounded-full after:rounded-full'

    return (
      <Avatar
        size="lg"
        className={cn(
          'ring-panel ring-2 data-[size=lg]:size-14 sm:data-[size=lg]:size-16',
          radiusClass,
          className
        )}
      >
        {src ? <AvatarImage src={src} alt="" /> : null}
        <AvatarFallback className={cn('text-heading', colorClass)}>
          {initials}
        </AvatarFallback>
      </Avatar>
    )
  }

  const radiusClass = isSquare
    ? 'rounded-(--console-radius-control) after:rounded-(--console-radius-control)'
    : 'rounded-full after:rounded-full'

  return (
    <Avatar size="default" className={cn(radiusClass, className)}>
      {src ? <AvatarImage src={src} alt="" /> : null}
      <AvatarFallback className={cn('text-caption', colorClass)}>
        {initials}
      </AvatarFallback>
    </Avatar>
  )
}
