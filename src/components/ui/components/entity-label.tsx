'use client'

import Link from 'next/link'

import { AppMark, type AppMarkSize } from './app-mark'
import { OrgAvatar } from './org-avatar'
import { UserAvatar } from './user-avatar'
import { cn } from '../lib/utils'

export type EntityKind = 'app' | 'user' | 'organization'
export type EntityLabelSize = AppMarkSize

/** Same 16, 20, 24 and 36 px steps as `AppMark` and `UserAvatar`. */
const ORG_SIZE_CLASSES: Record<EntityLabelSize, string> = {
  xs: 'size-4 rounded-sm text-[0.5rem]',
  sm: 'size-5 rounded-sm text-[0.5625rem]',
  md: 'size-6 rounded-md text-[0.625rem]',
  lg: 'size-9 rounded-lg text-xs',
}

const GAP_CLASSES: Record<EntityLabelSize, string> = {
  xs: 'gap-1.5',
  sm: 'gap-1.5',
  md: 'gap-2',
  lg: 'gap-2.5',
}

/** An app, user or organization's mark at one shared size scale. */
function EntityMark({
  kind,
  name,
  imageUrl,
  email,
  size,
}: {
  kind: EntityKind
  name: string
  imageUrl?: string | null
  email?: string | null
  size: EntityLabelSize
}) {
  if (kind === 'app') {
    return <AppMark name={name} logoUrl={imageUrl} size={size} />
  }
  if (kind === 'user') {
    return (
      <UserAvatar name={name} email={email} imageUrl={imageUrl} size={size} />
    )
  }
  return (
    <OrgAvatar
      name={name}
      src={imageUrl}
      size="sm"
      className={ORG_SIZE_CLASSES[size]}
    />
  )
}

/**
 * An app, user or organization on one line: its mark, then its name,
 * truncated. Lists, table cells, facts and breadcrumbs use this instead of a
 * bare name. `secondary` (an email, a slug) goes on a muted line under the
 * name; `href` makes the whole label a link.
 */
export function EntityLabel({
  kind,
  name,
  imageUrl,
  secondary,
  size = 'md',
  href,
  className,
}: {
  kind: EntityKind
  name: string
  imageUrl?: string | null
  /** An email or slug, shown muted under the name. */
  secondary?: string | null
  size?: EntityLabelSize
  href?: string
  className?: string
}) {
  const content = (
    <>
      {/* The name beside it is the label; the mark's initials are not. */}
      <span aria-hidden="true" className="contents">
        <EntityMark
          kind={kind}
          name={name}
          imageUrl={imageUrl}
          email={kind === 'user' ? secondary : undefined}
          size={size}
        />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="truncate">{name}</span>
        {secondary ? (
          <span className="text-muted-foreground truncate text-xs">
            {secondary}
          </span>
        ) : null}
      </span>
    </>
  )
  const base = cn('flex min-w-0 items-center', GAP_CLASSES[size], className)

  if (href) {
    return (
      <Link
        href={href}
        data-entity-kind={kind}
        className={cn(base, 'hover:underline')}
      >
        {content}
      </Link>
    )
  }
  return (
    <span data-entity-kind={kind} className={base}>
      {content}
    </span>
  )
}
