'use client'

import * as React from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'

import { cn } from '@/lib/utils'
import { MoreHorizontalIcon, Plus, RefreshCw } from '@/components/ui/icons'
import { Button, buttonVariants } from '@/design-system/primitives/button'
import {
  ACTION_ICONS,
  FloatingActions,
  type DropdownAction,
} from '@/design-system/layout/floating-actions'
import { PageTitle } from '@/design-system/layout/page'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/design-system/overlays/dropdown-menu'

const STANDARD_TRANSFER_ACTIONS: DropdownAction[] = [
  { label: 'Import', icon: 'import', disabled: true },
  { label: 'Export', icon: 'export', disabled: true },
]

type Props = (
  | { title: string; titleView?: never }
  /** Interactive page heading for the current list view. */
  | { title?: never; titleView: React.ReactNode }
) & {
  /**
   * Kept for call sites; announced to assistive technology only. The design
   * puts no explanatory paragraph under a heading.
   */
  description?: string
  primaryLabel?: string
  /** Render the primary action as an icon-only button. */
  primaryIconOnly?: boolean
  primaryDisabled?: boolean
  /** The charcoal primary by default; `outline` for a quieter action. */
  primaryVariant?: 'default' | 'outline'
  /**
   * How the primary action behaves below `md`, where it moves into the
   * floating capsule. `'fab-owns-it'` leaves it out of the capsule because the
   * host already renders a floating action button for the same action — two
   * primary affordances on one screen is one too many. Defaults to `'button'`.
   */
  mobilePrimary?: 'button' | 'fab-owns-it'
  /** Navigate to this URL when the primary button is clicked. */
  primaryHref?: string
  /** Called when the primary button is clicked (ignored if primaryHref is set). */
  onPrimaryAction?: () => void
  dropdownActions?: DropdownAction[]
  /** Add a Refresh item to the dropdown that calls router.refresh(). */
  refresh?: boolean
  /**
   * `page` is the page header: a title-size heading with the actions on the
   * right. `card` is the title row of a table card: card-size heading, with the
   * `search` field beside the actions.
   */
  variant?: 'page' | 'card'
  /** Search field, shown before the actions. Pass an `InlineSearchInput`. */
  search?: React.ReactNode
  /** Inline toolbar controls (e.g. Filter menu button, Sort, Display) on the right. */
  controls?: React.ReactNode
  /** Secondary filters or active filter chip row, rendered after the page header. */
  filters?: React.ReactNode
}

export function ResourceToolbar({
  title,
  titleView,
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
  controls,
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

  const buttonSize = primaryIconOnly ? 'icon' : 'default'

  const primaryButton = primaryLabel ? (
    primaryHref ? (
      <Link
        href={primaryDisabled ? '#' : primaryHref}
        aria-disabled={primaryDisabled}
        aria-label={primaryIconOnly ? primaryLabel : undefined}
        tabIndex={primaryDisabled ? -1 : undefined}
        className={cn(
          buttonVariants({ variant: primaryVariant, size: buttonSize }),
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
        size={buttonSize}
      >
        <Plus className="size-4" strokeWidth={2.25} />
        {primaryIconOnly ? null : primaryLabel}
      </Button>
    )
  ) : null

  const hasDropdown = refresh || actions.length > 0

  // The phone shows these in the floating capsule instead of as buttons.
  const phoneMenu: DropdownAction[] = [
    ...(refresh
      ? [
          {
            label: 'Refresh',
            icon: 'refresh' as const,
            onClick: () => router.refresh(),
          },
        ]
      : []),
    ...actions.map((action, index) =>
      refresh && index === 0 ? { ...action, separator: true } : action
    ),
  ]
  // Only the page header owns the capsule. A card's title row keeps its
  // buttons on a phone, and a page with both would stack two capsules.
  const useCapsule = variant === 'page'
  const phonePrimary =
    useCapsule && primaryLabel && mobilePrimary === 'button'
      ? {
          label: primaryLabel,
          href: primaryHref,
          onClick: onPrimaryAction,
          disabled: primaryDisabled,
        }
      : undefined
  const hasCapsule =
    useCapsule && (Boolean(phonePrimary) || phoneMenu.length > 0)

  return (
    <>
      <div
        data-console-ds
        data-slot="resource-toolbar"
        data-capsule={hasCapsule || undefined}
        className={cn(
          'group/toolbar',
          filters ? 'mb-3' : variant === 'page' ? 'mb-5 sm:mb-6' : 'mb-4'
        )}
      >
        {/*
        Desktop: title on the left, search and buttons on the right. Phone: the
        title takes its own line (leaving room for the floating capsule), the
        search drops full width under it, and the actions live in the capsule.
      */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 md:flex-nowrap">
          <div className="min-w-0 max-md:basis-full md:flex-1">
            {titleView ??
              (variant === 'page' ? (
                <PageTitle className="max-md:group-data-[capsule=true]/toolbar:pr-26">
                  {title}
                </PageTitle>
              ) : (
                <h2 className="text-heading text-fg">{title}</h2>
              ))}
            {description ? <p className="sr-only">{description}</p> : null}
          </div>

          <div className="flex min-w-0 items-center gap-2 max-md:contents md:shrink-0 md:justify-end">
            {search ? (
              <div className="max-md:order-last max-md:basis-full">
                {search}
              </div>
            ) : null}

            {controls ? (
              <div
                data-slot="toolbar-controls"
                className="flex flex-wrap items-center gap-2"
              >
                {controls}
              </div>
            ) : null}

            <div
              data-slot="toolbar-desktop-actions"
              className={cn(
                'items-center gap-2',
                useCapsule ? 'hidden md:flex' : 'flex'
              )}
            >
              {primaryButton}

              {hasDropdown ? (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    className={cn(
                      buttonVariants({ variant: 'outline', size: 'icon' }),
                      'rounded-pill'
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
                      const Icon = action.icon
                        ? ACTION_ICONS[action.icon]
                        : null
                      return (
                        <React.Fragment key={action.label}>
                          {action.separator && <DropdownMenuSeparator />}
                          <DropdownMenuItem
                            variant={
                              action.destructive ? 'destructive' : 'default'
                            }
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
        </div>

        {useCapsule ? (
          <FloatingActions primary={phonePrimary} menu={phoneMenu} />
        ) : null}
      </div>
      {filters ? (
        <div
          data-slot="list-filters"
          className={cn(
            'flex flex-wrap items-center justify-start gap-2',
            variant === 'page' ? 'mb-5 sm:mb-6' : 'mb-4'
          )}
        >
          {filters}
        </div>
      ) : null}
    </>
  )
}
