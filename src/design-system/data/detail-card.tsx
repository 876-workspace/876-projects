'use client'

import * as React from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

import { cn } from '@/lib/utils'
import { XIcon } from '@/components/ui/icons'
import { Button, buttonVariants } from '@/design-system/primitives/button'
import { isRouteTabActive, type RouteTabItem } from './route-tabs'

/**
 * The record surface for a list/detail section — a record, or the form that
 * creates one.
 *
 * It is deliberately chrome only: a header that names what is open and offers
 * a way out, an optional tab strip, a scrollable body, and a footer. What goes
 * inside is the route's business.
 *
 * It fills a `ListDetailShell`'s detail column as a card, or — with
 * `presentation="page"` — becomes the whole surface of a dedicated record
 * route.
 *
 * ```tsx
 * <DetailCard aria-label={`Customer: ${customer.name}`}>
 *   <DetailCardHeader
 *     icon={<CustomerAvatar name={customer.name} />}
 *     title={customer.name}
 *     meta={<Badge>Active</Badge>}
 *     subtitle={
 *       <DetailCardMeta>
 *         <DetailCardMetaItem icon={<Mail />} href={`mailto:${customer.email}`}>
 *           {customer.email}
 *         </DetailCardMetaItem>
 *       </DetailCardMeta>
 *     }
 *     actions={<EditButton />}
 *     onClose={close}
 *     closeLabel="Close customer details"
 *   />
 *   <DetailCardTabs>
 *     <DetailCardTab href={base} active={segment === null}>Overview</DetailCardTab>
 *   </DetailCardTabs>
 *   <DetailCardBody>{children}</DetailCardBody>
 *   <DetailCardIdBar>{customer.id}</DetailCardIdBar>
 * </DetailCard>
 * ```
 */
type DetailCardProps = React.ComponentProps<'section'> & {
  /**
   * The presentation the record uses.
   *
   * - `card` (default) — the record card that fills a split column.
   * - `page` — a dedicated record page: the same pinned header/tabs and
   *   scrolling-body mechanics without the card chrome. The record sits on the
   *   frame and each `DetailCardSection` becomes its own card.
   */
  presentation?: 'card' | 'page'
}

function DetailCard({ presentation, className, ...props }: DetailCardProps) {
  return (
    <section
      data-console-ds
      data-slot="detail-card"
      data-presentation={presentation}
      className={cn(
        // The card fills its pane and scrolls its own body, so the record's
        // name and tab strip stay pinned while the content moves under them.
        // `h-full` resolves to `auto` while the panes are stacked, where the
        // card grows and the pane scrolls instead.
        'group/detail-card flex h-full min-w-0 flex-col',
        presentation === 'page'
          ? 'min-h-0'
          : 'bg-panel border-line rounded-card overflow-hidden border',
        'motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-right-4 motion-safe:duration-300 motion-safe:ease-out',
        className
      )}
      {...props}
    />
  )
}

type DetailCardHeaderProps = {
  /** Leading visual — an avatar, a logo, or an icon in a tinted tile. */
  icon?: React.ReactNode
  title: React.ReactNode
  /** Secondary line under the title. A `DetailCardMeta` row belongs here. */
  subtitle?: React.ReactNode
  /** Rendered beside the title — badges, status, and the like. */
  meta?: React.ReactNode
  /** Record actions — edit, a `···` menu. Rendered before the close button. */
  actions?: React.ReactNode
  /** Closes the card. Omit for a card that cannot be dismissed. */
  onClose?: () => void
  /**
   * Closes the card by navigating back to the list. Use this instead of
   * `onClose` from a server component — it needs no client boundary. Ignored
   * when `onClose` is given.
   */
  closeHref?: string
  /** Accessible name for the close button. Say what is being closed. */
  closeLabel?: string
  className?: string
  children?: React.ReactNode
}

function DetailCardHeader({
  icon,
  title,
  subtitle,
  meta,
  actions,
  onClose,
  closeHref,
  closeLabel = 'Close',
  className,
  children,
}: DetailCardHeaderProps) {
  const closeIcon = <XIcon className="size-4" />
  const closeClassName = 'rounded-pill'
  return (
    <header
      data-slot="detail-card-header"
      className={cn(
        'border-divider px-card flex shrink-0 items-start gap-4 border-b py-5',
        className
      )}
    >
      {icon ? <div className="shrink-0">{icon}</div> : null}

      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-heading text-fg truncate">{title}</h2>
          {meta}
        </div>
        {subtitle ? (
          <div className="text-small text-fg-muted truncate">{subtitle}</div>
        ) : null}
        {children}
      </div>

      {actions || onClose || closeHref ? (
        <div className="flex shrink-0 items-center gap-2">
          {actions}
          {onClose ? (
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              onClick={onClose}
              aria-label={closeLabel}
              className={closeClassName}
            >
              {closeIcon}
            </Button>
          ) : closeHref ? (
            <Link
              href={closeHref}
              aria-label={closeLabel}
              className={cn(
                buttonVariants({ variant: 'outline', size: 'icon-sm' }),
                closeClassName
              )}
            >
              {closeIcon}
            </Link>
          ) : null}
        </div>
      ) : null}
    </header>
  )
}

/** Round tinted tile that holds an icon in a card header. */
function DetailCardIcon({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="detail-card-icon"
      className={cn(
        'bg-data-soft text-data-fg rounded-pill flex size-10 items-center justify-center [&_svg]:size-[18px]',
        className
      )}
      {...props}
    />
  )
}

/** Wrapping row of small muted facts under a card title. */
function DetailCardMeta({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="detail-card-meta"
      className={cn(
        'text-small text-fg-muted flex flex-wrap items-center gap-x-3 gap-y-1',
        className
      )}
      {...props}
    />
  )
}

type DetailCardMetaItemProps = {
  /** Small leading glyph. Sized and muted by this component. */
  icon?: React.ReactNode
  /** Renders the value as a link — `mailto:`, `tel:`, or a route. */
  href?: string
  className?: string
  children: React.ReactNode
}

/** One fact in a `DetailCardMeta` row, optionally an icon and a link. */
function DetailCardMetaItem({
  icon,
  href,
  className,
  children,
}: DetailCardMetaItemProps) {
  return (
    <span
      data-slot="detail-card-meta-item"
      className={cn(
        'inline-flex min-w-0 items-center gap-1',
        // The glyph is styled here so callers pass a bare icon element.
        '[&_svg]:text-fg-faint [&_svg]:size-3.5 [&_svg]:shrink-0',
        className
      )}
    >
      {icon}
      {href ? (
        <a href={href} className="hover:text-fg truncate hover:underline">
          {children}
        </a>
      ) : (
        <span className="truncate">{children}</span>
      )}
    </span>
  )
}

/**
 * Tab strip between a card's header and its body.
 *
 * It scrolls horizontally rather than wrapping, so a record with many tabs
 * keeps the card's height predictable.
 */
function DetailCardTabs({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="detail-card-tabs"
      className={cn('border-divider px-card shrink-0 border-b pt-3', className)}
    >
      <div
        className="flex [scrollbar-width:none] items-center gap-6 overflow-x-auto [&::-webkit-scrollbar]:hidden"
        {...props}
      />
    </div>
  )
}

type DetailCardTabProps = {
  href: string
  active?: boolean
  className?: string
  children: React.ReactNode
}

/** One tab in a `DetailCardTabs` strip. Navigation, not local state. */
function DetailCardTab({
  href,
  active = false,
  className,
  children,
}: DetailCardTabProps) {
  return (
    <Link
      data-slot="detail-card-tab"
      href={href}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'text-body -mb-px border-b-2 pb-3 whitespace-nowrap transition-colors',
        // Charcoal underline, never a color: status color lives on dots.
        active
          ? 'border-action text-fg font-medium'
          : 'text-fg-muted hover:text-fg border-transparent',
        className
      )}
    >
      {children}
    </Link>
  )
}

/**
 * The scrolling region. Everything that is not header, tabs, or footer goes
 * here.
 *
 * Deliberately **not** `overscroll-contain`: this pane sits in the page, not
 * over it. Containing the overscroll stops the wheel from reaching the page
 * once the pane is at its bounds.
 */
function DetailCardBody({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="detail-card-body"
      className={cn('p-card min-w-0 flex-1 overflow-y-auto', className)}
      {...props}
    />
  )
}

/** Pinned action row. Actions are right-aligned, primary last. */
function DetailCardFooter({
  className,
  ...props
}: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="detail-card-footer"
      className={cn(
        'border-divider px-card flex shrink-0 items-center justify-end gap-3 border-t py-4',
        className
      )}
      {...props}
    />
  )
}

/** Quiet strip pinning the record's own identifier to the bottom of the card. */
function DetailCardIdBar({
  className,
  ...props
}: React.ComponentProps<'footer'>) {
  return (
    <footer
      data-slot="detail-card-id-bar"
      className={cn(
        'border-divider text-fg-muted px-card text-caption flex shrink-0 items-center justify-between gap-3 border-t py-2.5 font-mono',
        className
      )}
      {...props}
    />
  )
}

/**
 * A card tab strip driven by the current route.
 *
 * This is what a section layout renders: it takes the same `RouteTabItem[]`
 * the page-level `RouteTabs` takes, so a record's tabs are declared once, as
 * data, in a server component.
 */
function DetailCardRouteTabs({
  tabs,
  className,
}: {
  tabs: readonly RouteTabItem[]
  className?: string
}) {
  const pathname = usePathname()

  return (
    <DetailCardTabs className={className}>
      {tabs.map((tab) => (
        <DetailCardTab
          key={tab.href}
          href={tab.href}
          active={isRouteTabActive(tab, pathname)}
        >
          {tab.label}
        </DetailCardTab>
      ))}
    </DetailCardTabs>
  )
}

/**
 * A titled block inside a card body.
 *
 * The card is already the surface, so a section is a heading and its content —
 * never another bordered card. The exception is a `presentation="page"`
 * record: there the body sits on the frame, so each section becomes its own
 * card.
 */
function DetailCardSection({
  title,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<'section'>, 'title'> & {
  title?: React.ReactNode
}) {
  return (
    <section
      data-slot="detail-card-section"
      className={cn(
        'min-w-0',
        'group-data-[presentation=page]/detail-card:bg-panel group-data-[presentation=page]/detail-card:border-line group-data-[presentation=page]/detail-card:rounded-card group-data-[presentation=page]/detail-card:p-card group-data-[presentation=page]/detail-card:border',
        className
      )}
      {...props}
    >
      {title ? <DetailCardSectionTitle>{title}</DetailCardSectionTitle> : null}
      {children}
    </section>
  )
}

/** Label above a card-body section. Sentence case, no tracking. */
function DetailCardSectionTitle({
  className,
  ...props
}: React.ComponentProps<'h3'>) {
  return (
    <h3
      data-slot="detail-card-section-title"
      className={cn('text-body text-fg mb-3 font-medium', className)}
      {...props}
    />
  )
}

/** Definition list for a section's facts. Two columns from `sm` up. */
function DetailCardFacts({ className, ...props }: React.ComponentProps<'dl'>) {
  return (
    <dl
      data-slot="detail-card-facts"
      className={cn('grid gap-x-6 gap-y-4 sm:grid-cols-2', className)}
      {...props}
    />
  )
}

/** One label/value pair. `mono` for identifiers and amounts. */
function DetailCardFact({
  label,
  value,
  mono = false,
  className,
}: {
  label: React.ReactNode
  value: React.ReactNode
  mono?: boolean
  className?: string
}) {
  return (
    <div data-slot="detail-card-fact" className={cn('min-w-0', className)}>
      <dt className="text-small text-fg-muted">{label}</dt>
      <dd
        className={cn(
          'text-body text-fg mt-1 truncate',
          mono && 'font-mono tabular-nums'
        )}
      >
        {value}
      </dd>
    </div>
  )
}

/**
 * The one number a record is about — an item's price, an invoice's total.
 *
 * A record card that opens with a wall of equal-weight facts gives the eye
 * nowhere to land; this is the fact that answers "what is this worth".
 */
function DetailCardHeadline({
  value,
  caption,
  className,
  ...props
}: React.ComponentProps<'div'> & {
  value: React.ReactNode
  caption?: React.ReactNode
}) {
  return (
    <div
      data-slot="detail-card-headline"
      className={cn('min-w-0', className)}
      {...props}
    >
      <p className="text-stat text-fg truncate tabular-nums">{value}</p>
      {caption ? (
        <p className="text-small text-fg-muted mt-1">{caption}</p>
      ) : null}
    </div>
  )
}

export {
  DetailCard,
  DetailCardHeader,
  DetailCardIcon,
  DetailCardMeta,
  DetailCardMetaItem,
  DetailCardTabs,
  DetailCardTab,
  DetailCardRouteTabs,
  DetailCardBody,
  DetailCardSection,
  DetailCardSectionTitle,
  DetailCardFacts,
  DetailCardFact,
  DetailCardHeadline,
  DetailCardFooter,
  DetailCardIdBar,
}
