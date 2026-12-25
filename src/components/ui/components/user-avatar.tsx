'use client'

import { Avatar, AvatarFallback, AvatarImage } from './avatar'
import { avatarColor, initialsOf } from './customer-avatar'
import { cn } from '../lib/utils'

export type UserAvatarSize = 'xs' | 'sm' | 'md' | 'lg'

/** Box and initials size per step: 16, 20, 24 and 36 px. */
const SIZE_CLASSES: Record<UserAvatarSize, string> = {
  xs: 'size-4 text-[0.5rem]',
  sm: 'size-5 text-[0.5625rem]',
  md: 'size-6 text-[0.625rem]',
  lg: 'size-9 text-xs',
}

/**
 * A person's round avatar: their picture when one exists, otherwise initials
 * on a tint derived from their name, so the same person keeps the same colour
 * everywhere. The initials are also what shows when the picture fails to
 * load. With no name the email is used, so a not-yet-named invitee still gets
 * a stable mark.
 *
 * The one way to show a user visually: put the name beside it, or use
 * `EntityLabel`.
 */
export function UserAvatar({
  name,
  email,
  imageUrl,
  size = 'md',
  className,
}: {
  name?: string | null
  email?: string | null
  imageUrl?: string | null
  size?: UserAvatarSize
  className?: string
}) {
  const label = name?.trim() || email?.trim() || ''
  return (
    <Avatar
      className={cn(
        'shrink-0 rounded-full after:rounded-full',
        SIZE_CLASSES[size],
        className
      )}
    >
      {imageUrl ? <AvatarImage src={imageUrl} alt="" /> : null}
      <AvatarFallback
        className={cn('text-[length:inherit]', avatarColor(label))}
      >
        {initialsOf(label)}
      </AvatarFallback>
    </Avatar>
  )
}
