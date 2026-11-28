import Link from 'next/link'
import type { ComponentProps, ReactNode } from 'react'

import { ChevronRight } from '@/components/ui/icons'
import { cn } from '@/lib/utils'

/**
 * Inset grouped lists, as in iOS Settings (Console D05): rounded groups on the
 * card surface, 52px rows on phone (48px desktop), separators inset past the
 * leading icon to the text, muted value on the right, drill-in chevron, inline
 * controls, red count badges, and a destructive action centred alone.
 */
function GroupedList({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="grouped-list"
      className={cn('flex flex-col gap-6', className)}
      {...props}
    />
  )
}

type GroupedListSectionProps = Omit<ComponentProps<'section'>, 'title'> & {
  /** Small muted label above the group. */
  label?: ReactNode
  /** Muted note under the group. */
  footer?: ReactNode
}

function GroupedListSection({
  label,
  footer,
  className,
  children,
  ...props
}: GroupedListSectionProps) {
  return (
    <section
      data-slot="grouped-list-section"
      className={cn('flex flex-col gap-1.5', className)}
      {...props}
    >
      {label ? (
        <h2 className="text-small text-fg-muted px-4 font-medium">{label}</h2>
      ) : null}
      <ul className="projects-grouped bg-card border-line rounded-card overflow-hidden border">
        {children}
      </ul>
      {footer ? (
        <p className="text-small text-fg-muted px-4">{footer}</p>
      ) : null}
    </section>
  )
}

type GroupedListRowProps = {
  /** Leading tile, usually a `DestinationTile` or an avatar. */
  icon?: ReactNode
  title: ReactNode
  /** Second line under the title. */
  description?: ReactNode
  /** Muted text at the right, such as a current setting or status. */
  value?: ReactNode
  /** A red/pink count for waiting items; hidden when zero or absent. */
  badge?: number
  /** Accessible label for the badge count; defaults to `${badge} waiting`. */
  badgeLabel?: string
  /** An inline control at the right, such as a Switch. */
  control?: ReactNode
  /** Show a drill-in chevron. Defaults to on for a row with `href`. */
  chevron?: boolean
  href?: string
  onClick?: () => void
  /** Centred destructive text, for an action that stands alone (Sign out). */
  destructive?: boolean
  disabled?: boolean
  /** Marks the row for the active route. */
  current?: boolean
  /** Tooltip / title attribute (e.g. "Planned"). */
  rowTitle?: string
  className?: string
}

const ROW =
  'projects-grouped-row relative flex w-full items-center gap-3 px-4 py-2 text-left outline-none transition-colors focus-visible:outline-info focus-visible:outline-2 focus-visible:-outline-offset-2'

const INTERACTIVE = 'hover:bg-hover active:bg-hover'

function GroupedListRow({
  icon,
  title,
  description,
  value,
  badge,
  badgeLabel,
  control,
  chevron,
  href,
  onClick,
  destructive = false,
  disabled = false,
  current = false,
  rowTitle,
  className,
}: GroupedListRowProps) {
  const interactive = Boolean(href || onClick) && !disabled
  const showChevron = chevron ?? (Boolean(href) && !destructive && !disabled)

  const body = destructive ? (
    <span className="text-body text-bad flex-1 text-center font-medium">
      {title}
    </span>
  ) : (
    <>
      {icon ? <span className="flex shrink-0">{icon}</span> : null}
      <span
        data-slot="grouped-list-text"
        className="flex min-w-0 flex-1 flex-col"
      >
        <span className="text-body text-fg font-medium break-words">
          {title}
        </span>
        {description ? (
          <span className="text-small text-fg-muted">{description}</span>
        ) : null}
      </span>
      {value !== undefined && value !== null ? (
        <span className="text-small text-fg-muted shrink-0 text-right">
          {value}
        </span>
      ) : null}
      {badge && badge > 0 ? (
        <span
          aria-label={badgeLabel ?? `${badge} waiting`}
          className="bg-bad text-on-tone text-caption rounded-pill flex h-5 min-w-5 shrink-0 items-center justify-center px-1.5 font-semibold tabular-nums"
        >
          {badge > 99 ? '99+' : badge}
        </span>
      ) : null}
      {control ? <span className="flex shrink-0">{control}</span> : null}
      {showChevron ? (
        <ChevronRight
          aria-hidden="true"
          className="text-fg-subtle size-4 shrink-0"
        />
      ) : null}
    </>
  )

  const classes = cn(
    ROW,
    interactive && INTERACTIVE,
    disabled && 'cursor-not-allowed opacity-60',
    current && 'bg-hover',
    className
  )

  return (
    <li
      data-slot="grouped-list-row"
      data-destructive={destructive || undefined}
      data-has-icon={icon && !destructive ? true : undefined}
    >
      {href && !disabled ? (
        <Link
          href={href}
          onClick={onClick}
          aria-current={current ? 'page' : undefined}
          title={rowTitle}
          className={classes}
        >
          {body}
        </Link>
      ) : onClick ? (
        <button
          type="button"
          onClick={onClick}
          disabled={disabled}
          title={rowTitle}
          className={classes}
        >
          {body}
        </button>
      ) : (
        <div
          aria-disabled={disabled || undefined}
          title={rowTitle}
          className={classes}
        >
          {body}
        </div>
      )}
    </li>
  )
}

export { GroupedList, GroupedListSection, GroupedListRow }
export type { GroupedListRowProps, GroupedListSectionProps }
