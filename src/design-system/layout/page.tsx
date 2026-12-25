import type { ComponentProps, ReactNode } from 'react'

import { cn } from '@/lib/utils'

import { SectionRowSlot } from '@/design-system/adaptive/page-header/section-row-slot'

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
        // Fills the height of `<main>` on desktop so a list footer (`ListFooter`)
        // can drop to the bottom of a short list.
        'flex min-w-0 flex-col gap-[var(--console-page-gap)] md:min-h-full',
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
    <>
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
      <SectionRowSlot />
    </>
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
    <>
      <h1
        data-slot="page-title"
        data-console-ds=""
        className={cn('text-title text-fg min-w-0 break-words', className)}
        {...props}
      />
      {/* For a title with no header around it; a header's own slot wins. */}
      <SectionRowSlot />
    </>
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

export {
  PageBack,
  PageBackButton,
} from '@/design-system/adaptive/shell/page-chrome'

export { Page, PageHeader, PageTitle, PageDescription }
