import Link from 'next/link'
import type { ComponentProps, ReactNode } from 'react'

import { cn } from '@/lib/utils'
import { ChevronLeft } from '@/components/ui/icons'

/**
 * The outermost wrapper of a routed page. The shell already supplies the page
 * insets, so this only stacks its children with the page gap between them.
 * `hub` stays accepted for the landing pages that pass it; a hub reads the same
 * as any other page here.
 */
function Page({
  hub = false,
  className,
  ...props
}: ComponentProps<'div'> & { hub?: boolean }) {
  return (
    <div
      data-slot="page"
      data-hub={hub || undefined}
      data-console-ds=""
      className={cn(
        'flex min-w-0 flex-col gap-[var(--console-page-gap)]',
        className
      )}
      {...props}
    />
  )
}

/**
 * Title block on the left, actions on the right and aligned to its bottom edge.
 * On a phone the actions drop to a row under the title.
 */
function PageHeader({
  actions,
  className,
  children,
  ...props
}: ComponentProps<'header'> & {
  /** Buttons for the right side of the header. */
  actions?: ReactNode
}) {
  return (
    <header
      data-slot="page-header"
      data-console-ds=""
      className={cn(
        'flex flex-col gap-4 md:flex-row md:items-end md:justify-between md:gap-6',
        className
      )}
      {...props}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-2">{children}</div>
      {actions ? (
        <div
          data-slot="page-actions"
          className="flex shrink-0 flex-wrap items-center gap-2 md:justify-end"
        >
          {actions}
        </div>
      ) : null}
    </header>
  )
}

/**
 * Page `<h1>`: the page name, never truncated. 30 bold on a phone (it
 * collapses into the top bar on scroll); Margin's light display on desktop.
 */
function PageTitle({
  status,
  className,
  ...props
}: ComponentProps<'h1'> & {
  /** A status pill or similar, shown beside the title. */
  status?: ReactNode
}) {
  const title = (
    <h1
      data-slot="page-title"
      data-console-ds=""
      className={cn('text-title text-fg min-w-0 break-words', className)}
      {...props}
    />
  )

  if (!status) return title

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      {title}
      <div data-slot="page-status" className="flex shrink-0 items-center">
        {status}
      </div>
    </div>
  )
}

function PageDescription({ className, ...props }: ComponentProps<'p'>) {
  return (
    <p
      data-slot="page-description"
      data-console-ds=""
      className={cn('text-body text-fg-body max-w-prose', className)}
      {...props}
    />
  )
}

type PageBackProps = {
  href: string
  label: string
  className?: string
}

/**
 * The phone's round back button (D05): translucent, fixed at the top left in
 * the bar zone above the large title, opposite the actions capsule. Phones
 * only; Console shows no breadcrumb trail at any width. When a page renders
 * one, the shell's own section back button steps aside for it.
 */
function PageBack({ href, label, className }: PageBackProps) {
  return (
    <Link
      href={href}
      aria-label={`Back to ${label}`}
      data-slot="page-back"
      data-console-ds=""
      className={cn('ds-back md:hidden', className)}
    >
      <ChevronLeft aria-hidden="true" className="size-5" />
    </Link>
  )
}

export { Page, PageHeader, PageTitle, PageDescription, PageBack }
