import Link from 'next/link'
import type { ComponentProps, ReactNode } from 'react'

import { ChevronRightIcon } from '@/components/ui/icons'
import { cn } from '@/lib/utils'

/**
 * Page section: one header and its content. Rhythm only; Console has no
 * section wrapper, so this keeps the vertical stack and nothing else.
 */
export function Section({
  children,
  className,
  ...rest
}: { children: ReactNode; className?: string } & Omit<
  ComponentProps<'section'>,
  'children' | 'className'
>) {
  return (
    <section className={cn('flex min-w-0 flex-col gap-3', className)} {...rest}>
      {children}
    </section>
  )
}

/**
 * Section header above a card or list: title, an optional quiet detail and an
 * optional "See all" link or action. For headings inside a card use
 * `CardHeader`.
 */
export function SectionHeader({
  title,
  detail,
  action,
  href,
  id,
}: {
  title: ReactNode
  detail?: ReactNode
  action?: ReactNode
  href?: string
  id?: string
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-3">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
        <h2
          id={id}
          className="text-heading text-fg leading-tight font-medium break-words"
        >
          {title}
        </h2>
        {detail ? (
          <span className="text-caption text-fg-muted truncate">{detail}</span>
        ) : null}
      </div>
      {action ??
        (href ? (
          <Link
            href={href}
            className="text-small text-fg-body hover:text-fg inline-flex shrink-0 items-center gap-0.5 font-medium"
          >
            See all
            <ChevronRightIcon aria-hidden="true" className="size-3.5" />
          </Link>
        ) : null)}
    </div>
  )
}

/**
 * Group heading for a form or settings group that is not the first child of a
 * card. A heading at the top of a card is a `CardHeader`.
 */
export function SectionHeading({
  title,
  href,
  detail,
  id,
}: {
  title: string
  href?: string
  detail?: string
  id?: string
}) {
  return (
    <div className="mb-3 flex min-w-0 items-baseline justify-between gap-3">
      <div className="flex min-w-0 items-baseline gap-2">
        <h2 id={id} className="text-heading text-fg leading-6 font-medium">
          {title}
        </h2>
        {detail ? (
          <span className="text-caption text-fg-muted truncate">{detail}</span>
        ) : null}
      </div>
      {href ? (
        <Link
          href={href}
          className="text-caption text-fg-muted hover:text-fg shrink-0 font-medium"
        >
          See all
        </Link>
      ) : null}
    </div>
  )
}
