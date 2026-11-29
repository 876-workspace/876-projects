'use client'

import * as React from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArrowDownFromLine,
  ArrowUpFromLine,
  MoreHorizontalIcon,
  Plus,
  RefreshCw,
  Trash,
} from '../icons.js'
import { cn } from '../lib/utils.js'
import { Button, buttonVariants } from './button.js'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './dropdown-menu.js'

const ACTION_ICONS = {
  import: ArrowUpFromLine,
  export: ArrowDownFromLine,
  delete: Trash,
} as const

const STANDARD_TRANSFER_ACTIONS: DropdownAction[] = [
  { label: 'Import', icon: 'import', disabled: true },
  { label: 'Export', icon: 'export', disabled: true },
]

export type DropdownActionIcon = keyof typeof ACTION_ICONS

export type DropdownAction = {
  label: string
  icon?: DropdownActionIcon
  onClick?: () => void
  /** Navigate to this URL when clicked (serializable — usable from server components). */
  href?: string
  /** Render a separator above this item. */
  separator?: boolean
  /** Render in destructive/red style. */
  destructive?: boolean
  /** Keep the action visible when its capability is not available yet. */
  disabled?: boolean
}

type Props = {
  title: string
  /**
   * Renders in place of the plain `title` heading — e.g. a filterable
   * heading control. Keeps the same layout slot; the right-side actions are
   * unaffected. `title` is still required (used as the fallback label).
   */
  titleFilter?: React.ReactNode
  description?: string
  primaryLabel?: string
  /** Render the primary action as an icon-only button. */
  primaryIconOnly?: boolean
  primaryDisabled?: boolean
  primaryVariant?:
    'default' | 'secondary' | 'outline' | 'ghost' | 'destructive' | 'link'
  /**
   * How the primary action behaves below `sm`. `'fab-owns-it'` suppresses the
   * primary button on phone because the host already renders a floating action
   * button for the same action — two primary affordances on one screen is one
   * too many. Defaults to `'button'`, which is the existing behaviour.
   */
  mobilePrimary?: 'button' | 'fab-owns-it'
  /** Navigate to this URL when the primary button is clicked. */
  primaryHref?: string
  /** Called when the primary button is clicked (ignored if primaryHref is set). */
  onPrimaryAction?: () => void
  dropdownActions?: DropdownAction[]
  /** Add a Refresh item to the dropdown that calls router.refresh(). */
  refresh?: boolean
  /** `page` is the page header; `card` is a table card title row. */
  variant?: 'page' | 'card'
  /** Optional single search field placed before the actions. */
  search?: React.ReactNode
  /** Optional secondary filters rendered after the header row. */
  filters?: React.ReactNode
}

export function ResourceToolbar({
  title,
  titleFilter,
  description,
  primaryLabel,
  primaryIconOnly = false,
  primaryDisabled = false,
  primaryVariant = 'default',
  mobilePrimary = 'button',
  primaryHref,
  onPrimaryAction,
  dropdownActions = [],
  refresh = false,
  variant = 'page',
  search,
  filters,
}: Props) {
  const router = useRouter()

  const transferActions = refresh
    ? STANDARD_TRANSFER_ACTIONS.filter(
        (standardAction) =>
          !dropdownActions.some((action) => action.icon === standardAction.icon)
      )
    : []
  const actions = [...transferActions, ...dropdownActions]

  const primaryButton = primaryLabel ? (
    primaryHref ? (
      <Link
        href={primaryDisabled ? '#' : primaryHref}
        aria-disabled={primaryDisabled}
        aria-label={primaryIconOnly ? primaryLabel : undefined}
        tabIndex={primaryDisabled ? -1 : undefined}
        className={cn(
          buttonVariants({
            variant: primaryVariant,
            size: primaryIconOnly ? 'icon-sm' : 'sm',
          }),
          primaryDisabled && 'pointer-events-none opacity-60'
        )}
      >
        <Plus className="size-4" strokeWidth={2.25} />
        {primaryIconOnly ? null : primaryLabel}
      </Link>
    ) : (
      <Button
        variant={primaryVariant}
        disabled={primaryDisabled}
        className="disabled:opacity-60"
        onClick={onPrimaryAction}
        aria-label={primaryIconOnly ? primaryLabel : undefined}
        size={primaryIconOnly ? 'icon-sm' : 'sm'}
      >
        <Plus className="size-4" strokeWidth={2.25} />
        {primaryIconOnly ? null : primaryLabel}
      </Button>
    )
  ) : null

  const hasDropdown = refresh || actions.length > 0
  const titleClassName = variant === 'page' ? 'text-title' : 'text-heading'

  return (
    <>
      <div
        data-slot="resource-toolbar"
        className={cn(
          'flex flex-wrap items-center justify-between gap-x-4 gap-y-3 sm:flex-nowrap',
          variant === 'page' ? 'mb-5 sm:mb-6' : 'mb-4'
        )}
      >
        <div className="min-w-0 max-sm:basis-full sm:flex-1">
          {titleFilter ? (
            <div className={cn(titleClassName, 'text-fg')}>{titleFilter}</div>
          ) : (
            <h1 className={cn(titleClassName, 'text-fg')}>{title}</h1>
          )}
          {description ? (
            <p className="text-muted-foreground mt-1 text-sm">{description}</p>
          ) : null}
        </div>

        <div className="flex min-w-0 items-center justify-end gap-2 max-sm:w-full sm:shrink-0">
          {search ? (
            <div className="min-w-0 flex-1 sm:w-64 sm:flex-none">{search}</div>
          ) : null}

          {primaryButton ? (
            <span
              className={cn(
                '876-toolbar-mobile-primary',
                mobilePrimary === 'fab-owns-it'
                  ? 'hidden sm:!inline-flex'
                  : 'sm:!block'
              )}
            >
              {primaryButton}
            </span>
          ) : null}

          {hasDropdown ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                className={cn(
                  buttonVariants({ variant: 'ghost', size: 'icon' }),
                  'size-9 rounded-full border-0 sm:size-8 sm:border sm:border-border-strong sm:bg-background sm:shadow-xs'
                )}
                aria-label="More actions"
              >
                <MoreHorizontalIcon className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-auto min-w-40">
                {refresh && (
                  <DropdownMenuItem onClick={() => router.refresh()}>
                    <RefreshCw className="size-4" />
                    Refresh
                  </DropdownMenuItem>
                )}
                {refresh && actions.length > 0 && <DropdownMenuSeparator />}
                {actions.map((action) => {
                  const Icon = action.icon ? ACTION_ICONS[action.icon] : null
                  return (
                    <React.Fragment key={action.label}>
                      {action.separator && <DropdownMenuSeparator />}
                      <DropdownMenuItem
                        variant={action.destructive ? 'destructive' : 'default'}
                        disabled={action.disabled}
                        onClick={action.onClick}
                        render={
                          action.href && !action.disabled ? (
                            <Link href={action.href} />
                          ) : undefined
                        }
                      >
                        {Icon && <Icon className="size-4" />}
                        {action.label}
                      </DropdownMenuItem>
                    </React.Fragment>
                  )
                })}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </div>
      {filters ? (
        <div
          data-slot="list-filters"
          className="mb-4 flex flex-wrap items-center justify-end gap-2"
        >
          {filters}
        </div>
      ) : null}
    </>
  )
}
