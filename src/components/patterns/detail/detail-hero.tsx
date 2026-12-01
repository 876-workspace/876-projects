import { Children, type ReactNode } from 'react'

import { PageTitle } from '@/design-system/layout/page'
import { cn } from '@/lib/utils'

/**
 * The phone's hero card at the top of a record (Console D05): a large icon or
 * the record's own logo, the name as the page title, its status, and one
 * sentence describing it.
 *
 * By default (`responsive = false`), renders as a phone-only hero card
 * (`md:hidden`) beside a separate desktop header. With `responsive = true`,
 * renders a single semantic header built on Console's `PageTitle` and card
 * tokens (`bg-panel`, `border-line`, `rounded-card`) that shows the phone hero
 * card below `md` and transitions to the Console desktop record header at `md`
 * and wider without duplicating headings or interactive editors.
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
  /** Optional context shown above the title on desktop. */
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

  if (!responsive) {
    return (
      <section
        data-slot="detail-hero"
        data-console-ds=""
        className={cn(
          'bg-panel border-line rounded-card flex flex-col items-start gap-3 border p-5 md:hidden',
          className
        )}
      >
        {icon ? (
          <div className="flex shrink-0 [&_img]:size-16 [&>*]:size-16">
            {icon}
          </div>
        ) : null}
        <div className="flex min-w-0 flex-col gap-1.5">
          {titleSlot ??
            (titleAs === 'h1' ? (
              <PageTitle>{title}</PageTitle>
            ) : (
              <h2 className="text-heading text-fg min-w-0 break-words">
                {title}
              </h2>
            ))}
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
                  <span aria-hidden="true" className="text-fg-muted">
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
      data-console-ds=""
      className={cn(
        'flex min-w-0 flex-col gap-3 max-md:rounded-card max-md:border-line max-md:bg-panel max-md:border max-md:p-5 md:gap-2',
        className
      )}
    >
      {eyebrow ? (
        <div className="text-caption text-fg-muted max-md:hidden">{eyebrow}</div>
      ) : null}
      <div className="flex min-w-0 flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-6">
        <div className="flex min-w-0 flex-1 flex-col items-start gap-3 md:flex-row md:items-start md:gap-4">
          {icon ? (
            <div
              className={cn(
                'flex shrink-0 max-md:[&_img]:size-16 max-md:[&>*]:size-16 md:[&_img]:size-11 md:[&>*]:size-11',
                iconDesktop === 'hide' && 'md:hidden'
              )}
            >
              {icon}
            </div>
          ) : null}
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <div className="flex min-w-0 flex-col items-start gap-1.5 md:flex-row md:flex-wrap md:items-center md:gap-x-3 md:gap-y-1.5">
              {titleSlot ??
                (titleAs === 'h1' ? (
                  <PageTitle>{title}</PageTitle>
                ) : (
                  <h2 className="text-heading text-fg min-w-0 break-words">
                    {title}
                  </h2>
                ))}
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
                      <span aria-hidden="true" className="text-fg-muted">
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
          <div className="flex shrink-0 flex-wrap items-center gap-2 max-md:w-full">
            {actions}
          </div>
        ) : null}
      </div>
    </header>
  )
}
