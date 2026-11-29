import { Children, type ReactNode } from 'react'

import { cn } from '@/lib/utils'

/**
 * The phone's hero card at the top of a record (Console D05, as iOS Settings >
 * General): a large icon or the record's own logo, the name as the page title,
 * its status, and one sentence describing it.
 *
 * By default (`responsive = false`), renders as a phone-only hero card
 * (`sm:hidden`) beside a separate desktop header. With `responsive = true`,
 * renders a single semantic header that shows the phone hero card below `sm`
 * and transitions to the clean Console desktop record header at `sm` and wider
 * without duplicating headings or interactive editors.
 */
export function DetailHero({
  icon,
  iconDesktop = 'show',
  eyebrow,
  title,
  titleSlot,
  titleAs = 'h1',
  status,
  description,
  facts,
  actions,
  responsive = false,
  className,
}: {
  /** A large logo, avatar or solid icon, about 64px across on phone. */
  icon?: ReactNode
  /** Whether the icon stays visible on desktop when `responsive` is true. */
  iconDesktop?: 'show' | 'hide'
  /** Optional breadcrumb/eyebrow shown above the title on desktop (and compactly on phone). */
  eyebrow?: ReactNode
  /** Plain title text or node rendered in the heading. Ignored when `titleSlot` is passed. */
  title?: ReactNode
  /** Custom heading element (e.g. an inline title editor that owns its own `<h1>`). */
  titleSlot?: ReactNode
  /** Heading tag when `title` is used. Defaults to `h1`. */
  titleAs?: 'h1' | 'h2'
  status?: ReactNode
  /** One sentence or summary slot about the record. */
  description?: ReactNode
  /** Short facts joined into one muted line under the description. */
  facts?: ReactNode[]
  /** Trailing actions (aligned right on desktop, stacked below on phone). */
  actions?: ReactNode
  /** Render as both phone hero card and desktop record header in one DOM tree. */
  responsive?: boolean
  className?: string
}) {
  const shown = Children.toArray(facts).filter(Boolean)
  const Heading = titleAs

  if (!responsive) {
    return (
      <section
        data-slot="detail-hero"
        className={cn(
          'bg-card border-line rounded-card flex flex-col items-start gap-3 border p-5 sm:hidden',
          className
        )}
      >
        {icon ? (
          <div className="flex shrink-0 [&_img]:size-16 [&>*]:size-16">
            {icon}
          </div>
        ) : null}
        <div className="flex min-w-0 flex-col gap-1.5">
          {titleSlot ?? (
            <Heading className="projects-page-title text-fg break-words">
              {title}
            </Heading>
          )}
          {status ? <div className="flex flex-wrap gap-2">{status}</div> : null}
        </div>
        {description ? (
          <div className="text-body text-fg-body">{description}</div>
        ) : null}
        {shown.length > 0 ? (
          <p className="text-small text-fg-muted flex flex-wrap gap-x-2 gap-y-1">
            {shown.map((fact, index) => (
              <span key={index} className="inline-flex items-center gap-2">
                {index > 0 ? (
                  <span aria-hidden="true" className="text-fg-subtle">
                    ·
                  </span>
                ) : null}
                {fact}
              </span>
            ))}
          </p>
        ) : null}
        {actions ? (
          <div className="flex w-full flex-wrap items-center gap-2 pt-1">
            {actions}
          </div>
        ) : null}
      </section>
    )
  }

  return (
    <header
      data-slot="detail-hero"
      data-responsive="true"
      className={cn(
        'flex min-w-0 flex-col gap-3 max-sm:rounded-card max-sm:border-line max-sm:bg-card max-sm:border max-sm:p-5 sm:gap-2',
        className
      )}
    >
      {eyebrow ? <div className="projects-eyebrow">{eyebrow}</div> : null}
      <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
        <div className="flex min-w-0 flex-1 flex-col items-start gap-3 sm:flex-row sm:items-start sm:gap-4">
          {icon ? (
            <div
              className={cn(
                'flex shrink-0 max-sm:[&_img]:size-16 max-sm:[&>*]:size-16 sm:[&_img]:size-11 sm:[&>*]:size-11',
                iconDesktop === 'hide' && 'sm:hidden'
              )}
            >
              {icon}
            </div>
          ) : null}
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <div className="flex min-w-0 flex-col items-start gap-1.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3 sm:gap-y-1.5">
              {titleSlot ?? (
                <Heading
                  className={cn(
                    titleAs === 'h1'
                      ? 'projects-page-title'
                      : 'text-heading text-fg font-semibold tracking-tight',
                    'text-fg min-w-0 break-words'
                  )}
                >
                  {title}
                </Heading>
              )}
              {status ? (
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {status}
                </div>
              ) : null}
            </div>
            {description ? (
              <div className="text-body text-fg-body max-w-3xl">
                {description}
              </div>
            ) : null}
            {shown.length > 0 ? (
              <p className="text-small text-fg-muted flex flex-wrap items-center gap-x-2 gap-y-1">
                {shown.map((fact, index) => (
                  <span key={index} className="inline-flex items-center gap-2">
                    {index > 0 ? (
                      <span aria-hidden="true" className="text-fg-subtle">
                        ·
                      </span>
                    ) : null}
                    {fact}
                  </span>
                ))}
              </p>
            ) : null}
          </div>
        </div>
        {actions ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2 max-sm:w-full">
            {actions}
          </div>
        ) : null}
      </div>
    </header>
  )
}
