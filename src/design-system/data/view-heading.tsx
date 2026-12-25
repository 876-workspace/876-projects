'use client'

import {
  useCallback,
  useId,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  ArchiveBox,
  CheckIcon,
  ChevronDown,
  SearchIcon,
  Star,
  StarOutline,
  Trash,
} from '@/components/ui/icons'
import { useIsCompact } from '@/design-system/adaptive/environment/use-size-class'
import { SectionRowSlot } from '@/design-system/adaptive/page-header/section-row-slot'
import {
  useViewHeading,
  type UseViewHeadingOptions,
  type ViewHeadingState,
  type ViewPreferenceHost,
} from '@/components/ui/components/use-view-heading'
import type { ViewMenuItem } from '@/components/ui/lib/view-menu'
import { cn } from '@/lib/utils'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/design-system/overlays/popover'
import {
  BottomSheet,
  BottomSheetContent,
  BottomSheetTitle,
} from '@/design-system/overlays/sheet'
import {
  fetchViewPreference,
  updateViewPreference,
} from '@/lib/client/view-preferences'

export type ViewHeadingProps = Omit<
  UseViewHeadingOptions,
  | 'defaultRef'
  | 'savePreference'
  | 'onPreferenceError'
  | 'onPreferenceSaved'
  | 'onPreferenceExternalChange'
> & {
  /** The list's name: the title when it has fewer than two views. */
  label: string
  /**
   * The resource's default view. Without it, a `status` list defaults to
   * Active when it offers one, and every other list to All.
   */
  defaultRef?: string
  /** Starts a new view from what the list shows now. */
  onNewView?: () => void
  /** Opens the filter builder on the selected view. */
  onEditFilters?: () => void
  manageHref?: string
  /** False when saved views could not be read; the menu says so. */
  savedViewsAvailable?: boolean
  staleDefaultNotice?: boolean
  onDismissStaleDefault?: () => void
}

const loadViewPreference = (resource: string) =>
  fetchViewPreference(resource, new AbortController().signal)

/** How a view menu outside a resource view reads and saves preferences. */
function useViewPreferenceHost(): ViewPreferenceHost {
  const router = useRouter()
  const refresh = useCallback(() => router.refresh(), [router])
  return useMemo(
    () => ({
      savePreference: updateViewPreference,
      loadPreference: loadViewPreference,
      onPreferenceError: () => toast.error('Could not save view preference'),
      onPreferenceSaved: (operation) => {
        if (operation === 'set-default' || operation === 'clear-default')
          refresh()
      },
      onPreferenceExternalChange: refresh,
    }),
    [refresh]
  )
}

const FOOTER_ICONS: Record<string, typeof ArchiveBox> = {
  archive: ArchiveBox,
  trash: Trash,
}
const focusRing =
  'outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)'

/**
 * The page title of a list, which opens its view menu: a popover from `md` up,
 * a bottom sheet on phones. It is the list's only view control.
 */
export function ViewHeading({
  label,
  defaultRef,
  paramKey = 'view',
  onNewView,
  onEditFilters,
  manageHref,
  savedViewsAvailable = true,
  staleDefaultNotice = false,
  onDismissStaleDefault,
  ...options
}: ViewHeadingProps) {
  const host = useViewPreferenceHost()
  const resolvedDefault =
    defaultRef ??
    (paramKey !== 'view' &&
    options.standardViews.some((view) => view.ref === 'system:active')
      ? 'system:active'
      : 'system:all')
  const state = useViewHeading({
    ...options,
    ...host,
    paramKey,
    defaultRef: resolvedDefault,
  })
  const [open, setOpen] = useState(false)
  const isPhone = useIsCompact()
  const searchRef = useRef<HTMLInputElement>(null)

  if (state.viewCount < 2 && !onNewView) {
    return (
      <>
        <h1
          data-slot="view-heading-title"
          className="text-title text-fg break-words"
        >
          {state.selected?.headingLabel ?? label}
        </h1>
        <SectionRowSlot />
      </>
    )
  }

  const visible = state.selected?.headingLabel ?? state.selected?.label ?? label
  const close = () => {
    setOpen(false)
    state.setSearch('')
  }
  const onOpenChange = (next: boolean) => (next ? setOpen(true) : close())
  const closeThen = (action?: () => void) =>
    action
      ? () => {
          close()
          action()
        }
      : undefined
  const trigger = (
    <>
      <span className="truncate">{visible}</span>
      <ChevronDown
        aria-hidden="true"
        className={cn(
          'text-fg-muted size-5 shrink-0 opacity-0 transition-[opacity,transform] duration-150 group-hover:opacity-100 group-focus-visible:opacity-100 [@media(hover:none)]:opacity-100',
          open && 'rotate-180 opacity-100'
        )}
      />
    </>
  )
  const triggerProps = {
    'aria-label': `${visible}, change view`,
    'data-slot': 'view-heading-trigger',
    className: cn(
      'group text-title text-fg hover:text-fg/80 inline-flex max-w-full items-center gap-1 rounded-lg text-left max-md:min-h-11',
      focusRing
    ),
  }
  const searchable = paramKey === 'view' || state.searchable
  const content = (
    <ViewMenuContent
      state={state}
      label={label}
      phone={isPhone}
      searchable={searchable}
      searchRef={searchRef}
      savedViewsAvailable={savedViewsAvailable}
      manageHref={manageHref}
      onNavigate={close}
      onNewView={closeThen(onNewView)}
      onEditFilters={closeThen(onEditFilters)}
    />
  )

  return (
    <div
      data-slot="view-heading"
      className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-2"
    >
      <h1 data-slot="view-heading-title" className="min-w-0 break-words">
        {isPhone ? (
          <BottomSheet open={open} onOpenChange={onOpenChange}>
            <button
              type="button"
              aria-expanded={open}
              aria-haspopup="dialog"
              onClick={() => setOpen(true)}
              {...triggerProps}
            >
              {trigger}
            </button>
            <BottomSheetContent
              aria-label={`${label} views`}
              showCloseButton={false}
              className="pt-6"
            >
              <BottomSheetTitle className="sr-only">{`${label} views`}</BottomSheetTitle>
              {content}
            </BottomSheetContent>
          </BottomSheet>
        ) : (
          <Popover open={open} onOpenChange={onOpenChange}>
            <PopoverTrigger {...triggerProps}>{trigger}</PopoverTrigger>
            <PopoverContent
              align="start"
              sideOffset={6}
              initialFocus={searchable ? searchRef : undefined}
              aria-label={`${label} views`}
              className="max-h-[min(70vh,var(--available-height))] w-[280px] gap-0 overflow-y-auto rounded-xl p-1.5"
            >
              {content}
            </PopoverContent>
          </Popover>
        )}
      </h1>
      {staleDefaultNotice ? (
        <div className="text-fg-muted text-caption flex flex-wrap items-center gap-2">
          <span role="status">
            Your previous default view is no longer available.
          </span>
          <button
            type="button"
            className={cn('min-h-9 underline', focusRing)}
            onClick={() => {
              setOpen(true)
              onDismissStaleDefault?.()
            }}
          >
            Choose default
          </button>
        </div>
      ) : null}
    </div>
  )
}

function ViewMenuContent({
  state,
  label,
  phone,
  searchable,
  searchRef,
  savedViewsAvailable,
  manageHref,
  onNavigate,
  onNewView,
  onEditFilters,
}: {
  state: ViewHeadingState
  label: string
  phone: boolean
  searchable: boolean
  searchRef: RefObject<HTMLInputElement | null>
  savedViewsAvailable: boolean
  manageHref?: string
  onNavigate: () => void
  onNewView?: () => void
  onEditFilters?: () => void
}) {
  const { selected } = state
  const showDefault = state.preferencesEnabled && selected
  const actionClass = cn(
    'text-body text-fg hover:bg-hover flex w-full items-center rounded-lg px-2 text-left disabled:pointer-events-none disabled:opacity-60',
    phone ? 'min-h-11' : 'min-h-9',
    focusRing
  )
  const sectionClass = (index: number) =>
    cn(index > 0 && 'border-line mt-1 border-t pt-1', phone && 'px-3')

  return (
    <div className={cn('flex min-h-0 flex-col', phone && 'pb-4')}>
      {searchable ? (
        <div className={cn('relative p-1 pb-1.5', phone && 'px-3')}>
          <SearchIcon
            aria-hidden="true"
            className={cn(
              'text-fg-muted pointer-events-none absolute top-1/2 size-4 -translate-y-1/2',
              phone ? 'left-6' : 'left-3.5'
            )}
          />
          <input
            ref={searchRef}
            type="search"
            aria-label="Search views"
            placeholder="Search views"
            value={state.search}
            onChange={(event) => state.setSearch(event.currentTarget.value)}
            className={cn(
              'bg-filled text-fg placeholder:text-fg-muted text-small w-full rounded-lg pr-2.5 pl-8',
              phone ? 'h-11' : 'h-8',
              focusRing
            )}
          />
        </div>
      ) : null}
      {savedViewsAvailable ? null : (
        <p role="status" className="text-caption text-fg-muted px-2 py-2">
          Saved views are unavailable right now.
        </p>
      )}
      {state.sections.length === 0 && state.footerViews.length === 0 ? (
        <p
          role="status"
          className="text-caption text-fg-muted py-2 text-center"
        >
          No views found
        </p>
      ) : null}
      {state.sections.map((section, index) => (
        <div
          key={section.key}
          role="group"
          aria-label={section.label}
          className={sectionClass(index)}
        >
          <p
            aria-hidden="true"
            className="text-fg-muted px-2 pt-1 pb-1 text-[0.6875rem] font-semibold tracking-wider uppercase"
          >
            {section.label}
          </p>
          {section.views.map((view) => (
            <ViewMenuRow
              key={view.ref}
              view={view}
              state={state}
              phone={phone}
              onNavigate={onNavigate}
            />
          ))}
        </div>
      ))}
      {state.footerViews.length ? (
        <div
          role="group"
          aria-label={`More ${label.toLowerCase()} views`}
          className={sectionClass(1)}
        >
          {state.footerViews.map((view) => (
            <ViewMenuRow
              key={view.ref}
              view={view}
              state={state}
              phone={phone}
              onNavigate={onNavigate}
              icon={view.icon ? FOOTER_ICONS[view.icon] : undefined}
            />
          ))}
        </div>
      ) : null}
      {showDefault || manageHref || onNewView || onEditFilters ? (
        <div className={sectionClass(1)}>
          {onNewView ? (
            <button type="button" className={actionClass} onClick={onNewView}>
              New view
            </button>
          ) : null}
          {onEditFilters ? (
            <button
              type="button"
              className={actionClass}
              onClick={onEditFilters}
            >
              Edit filters
            </button>
          ) : null}
          {manageHref ? (
            <Link
              href={manageHref}
              className={actionClass}
              onClick={onNavigate}
            >
              Manage views
            </Link>
          ) : null}
          {showDefault ? (
            <button
              type="button"
              className={actionClass}
              disabled={state.pending}
              onClick={() => void state.toggleDefault(selected.ref)}
            >
              {state.isDefault(selected.ref) ? 'Clear default' : 'Make default'}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

function ViewMenuRow({
  view,
  state,
  phone,
  onNavigate,
  icon: Icon,
}: {
  view: ViewMenuItem
  state: ViewHeadingState
  phone: boolean
  onNavigate: () => void
  icon?: typeof ArchiveBox
}) {
  const active = state.selected?.ref === view.ref
  const favourite = state.isFavourite(view.ref)
  const isDefault = state.isDefault(view.ref)
  const metaId = useId()
  return (
    <div
      className={cn(
        'flex items-center rounded-lg',
        active ? 'bg-accent-soft' : 'hover:bg-hover'
      )}
    >
      <Link
        href={state.hrefFor(view.ref)}
        aria-current={active ? 'true' : undefined}
        aria-label={
          view.count === undefined
            ? view.label
            : `${view.label}, ${view.count} records`
        }
        aria-describedby={isDefault ? metaId : undefined}
        onClick={onNavigate}
        className={cn(
          'text-body text-fg flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2',
          phone ? 'min-h-11' : 'min-h-9',
          active ? 'font-medium' : 'font-normal',
          focusRing
        )}
      >
        <span className="flex size-4 shrink-0 items-center justify-center">
          {active ? (
            <CheckIcon aria-hidden="true" className="text-accent-fg size-4" />
          ) : Icon ? (
            <Icon aria-hidden="true" className="text-fg-muted size-4" />
          ) : null}
        </span>
        <span className="truncate">{view.label}</span>
        {view.needsRepair ? (
          <span className="text-pink-fg text-caption">Needs repair</span>
        ) : null}
        <span
          id={metaId}
          className="text-fg-muted text-caption ml-auto inline-flex items-center gap-1 pl-2"
        >
          {isDefault ? <span>Default</span> : null}
          {view.count !== undefined ? (
            <span aria-hidden="true" className="tabular-nums">
              {view.count}
            </span>
          ) : null}
        </span>
      </Link>
      {state.preferencesEnabled ? (
        <button
          type="button"
          aria-label={
            favourite
              ? `Remove ${view.label} from favourites`
              : `Add ${view.label} to favourites`
          }
          aria-pressed={favourite}
          disabled={state.pending}
          onClick={() => void state.toggleFavourite(view.ref)}
          className={cn(
            'text-fg-muted hover:text-fg flex size-11 shrink-0 items-center justify-center rounded-lg disabled:opacity-60 md:size-9',
            focusRing
          )}
        >
          {favourite ? (
            <Star
              aria-hidden="true"
              className="size-4 text-(--console-info-fg)"
            />
          ) : (
            <StarOutline aria-hidden="true" className="size-4" />
          )}
        </button>
      ) : null}
    </div>
  )
}
