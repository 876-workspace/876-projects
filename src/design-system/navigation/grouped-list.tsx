import Link from 'next/link'
import type { ComponentProps, ReactNode } from 'react'

import { cn } from '@/lib/utils'
import { ChevronRight } from '@/components/ui/icons'

/**
 * Inset grouped lists, as in iOS Settings (D05): rounded groups on the card
 * surface (borderless and 22px round with `tone="sheet"`), rows 52 tall on a phone and 48 on desktop (`--console-list-row`),
 * separators inset to the text, a muted value on the right, a chevron for
 * drill-in, inline switches, and a destructive action centred alone.
 *
 * ```tsx
 * <GroupedList>
 *   <GroupedListSection label="Console">
 *     <GroupedListRow icon={<DestinationIcon …/>} title="Roles" value="3" href="/settings/users/roles" />
 *   </GroupedListSection>
 *   <GroupedListSection>
 *     <GroupedListRow title="Sign out" destructive onClick={signOut} />
 *   </GroupedListSection>
 * </GroupedList>
 * ```
 */
function GroupedList({
  tone = 'page',
  className,
  ...props
}: ComponentProps<'div'> & {
  /**
   * `page` (default): cards on the page, with a hairline border. `sheet`:
   * borderless cards 22px round, titles at 17px regular, for a bottom sheet
   * whose surface the cards sit on.
   */
  tone?: 'page' | 'sheet'
}) {
  return (
    <div
      data-console-ds=""
      data-slot="grouped-list"
      data-tone={tone}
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
      {label ? <h2 className="ds-grouped-label">{label}</h2> : null}
      <ul className="ds-grouped">{children}</ul>
      {footer ? <p className="ds-grouped-footer">{footer}</p> : null}
    </section>
  )
}

type GroupedListRowProps = {
  /** Leading tile, usually a `DestinationIcon` or an avatar. */
  icon?: ReactNode
  title: ReactNode
  /** Second line under the title. */
  description?: ReactNode
  /** Muted text at the right, such as a current setting. Never invented. */
  value?: ReactNode
  /** A red count for waiting items; hidden when zero. */
  badge?: number
  /** Accessible label for the badge count; defaults to `${badge} waiting`. */
  badgeLabel?: string
  /** An inline control at the right, such as a `Switch`. */
  control?: ReactNode
  /** Show a drill-in chevron. Defaults to on for a row with `href`. */
  chevron?: boolean
  href?: string
  onClick?: () => void
  /** Centred red text, for an action that stands alone (Sign out). */
  destructive?: boolean
  disabled?: boolean
  /** Marks the row for the page that is open. */
  current?: boolean
  /** Tooltip / title attribute on the row element. */
  rowTitle?: string
  className?: string
}

const ROW =
  'ds-grouped-row relative flex w-full min-h-(--console-list-row) items-center gap-3 px-4 py-2 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-(--console-focus)'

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
  const showChevron = chevron ?? (Boolean(href) && !destructive)

  const body = destructive ? (
    <span className="ds-grouped-title text-bad-fg flex-1 text-center">
      {title}
    </span>
  ) : (
    <>
      {icon ? <span className="flex shrink-0">{icon}</span> : null}
      <span
        data-slot="grouped-list-text"
        className="ds-grouped-text flex min-w-0 flex-1 flex-col"
      >
        <span className="ds-grouped-title text-fg break-words">{title}</span>
        {description ? (
          <span className="text-small text-fg-muted">{description}</span>
        ) : null}
      </span>
      {value !== undefined && value !== null ? (
        <span className="ds-grouped-value text-fg-muted shrink-0 text-right">
          {value}
        </span>
      ) : null}
      {badge ? (
        <span
          aria-label={badgeLabel ?? `${badge} waiting`}
          className="bg-pink text-on-tone text-caption rounded-pill flex h-5 min-w-5 shrink-0 items-center justify-center px-1.5 font-semibold tabular-nums"
        >
          {badge > 99 ? '99+' : badge}
        </span>
      ) : null}
      {control ? <span className="flex shrink-0">{control}</span> : null}
      {showChevron ? (
        <ChevronRight
          aria-hidden="true"
          className="text-fg-faint size-4 shrink-0"
        />
      ) : null}
    </>
  )

  const classes = cn(
    ROW,
    interactive && INTERACTIVE,
    disabled && 'opacity-50',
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
