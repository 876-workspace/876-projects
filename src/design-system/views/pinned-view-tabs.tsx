'use client'

import * as React from 'react'
import Link from 'next/link'

import { CheckIcon, Plus, SearchIcon, X } from '@/components/ui/icons'
import type {
  AddViewPickerItem,
  PinnedViewTabItem,
} from '@/components/ui/views/use-resource-view'
import { cn } from '@/lib/utils'
import { Button } from '@/design-system/primitives/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/design-system/overlays/popover'

export interface PinnedViewTabsProps {
  /** Currently pinned tabs in display order. */
  tabs: readonly PinnedViewTabItem[]
  /** Currently active view ref (`system:...` or `saved:...`). */
  activeRef: string
  /** Maximum pinned views allowed (defaults to 10). */
  maxPinned?: number
  /** Disables pin mutations while a preference save is in flight. */
  pending?: boolean
  /** System views listed under the Standard column of Add view. */
  standardViews: readonly AddViewPickerItem[]
  /** Caller's own saved views listed under Created by me. */
  createdByMeViews: readonly AddViewPickerItem[]
  /** Shared saved views created by other members listed under Shared with me. */
  sharedWithMeViews: readonly AddViewPickerItem[]
  /** Pins (when not already pinned) and navigates to the chosen view. */
  onSelectFromPicker: (ref: string) => void
  /** Unpins a tab. */
  onUnpin: (ref: string) => void
  /** Reorders pinned tabs (called with the complete ordered ref list). */
  onReorder: (refs: readonly string[]) => void
  /** Opens the Create new view dialog with the current filters. */
  onCreateNewView: () => void
  className?: string
}

/**
 * HubSpot/Shopify-style pinned view tabs above a resource table with
 * drag-to-reorder, unpin controls, horizontal scrolling on narrow viewports,
 * and a trailing `+ Add view (n/10)` picker.
 */
export function PinnedViewTabs({
  tabs,
  activeRef,
  maxPinned = 10,
  pending = false,
  standardViews,
  createdByMeViews,
  sharedWithMeViews,
  onSelectFromPicker,
  onUnpin,
  onReorder,
  onCreateNewView,
  className,
}: PinnedViewTabsProps) {
  const [pickerOpen, setPickerOpen] = React.useState(false)
  const [searchQuery, setSearchQuery] = React.useState('')
  const [draggedRef, setDraggedRef] = React.useState<string | null>(null)

  const pinnedSet = React.useMemo(
    () => new Set(tabs.map((tab) => tab.ref)),
    [tabs]
  )
  const atLimit = tabs.length >= maxPinned

  if (tabs.length === 0) return null

  function moveTab(sourceRef: string, targetRef: string) {
    if (sourceRef === targetRef) return
    const refs = tabs.map((tab) => tab.ref)
    const from = refs.indexOf(sourceRef)
    const to = refs.indexOf(targetRef)
    if (from === -1 || to === -1) return
    const next = [...refs]
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved!)
    onReorder(next)
  }

  function handleTabKeyDown(
    event: React.KeyboardEvent,
    tabRef: string,
    index: number
  ) {
    if (!event.altKey) return
    if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault()
      moveTab(tabRef, tabs[index - 1]!.ref)
    } else if (event.key === 'ArrowRight' && index < tabs.length - 1) {
      event.preventDefault()
      moveTab(tabRef, tabs[index + 1]!.ref)
    }
  }

  const normalizedQuery = searchQuery.trim().toLowerCase()
  const filterItems = (items: readonly AddViewPickerItem[]) =>
    normalizedQuery
      ? items.filter(
          (item) =>
            item.label.toLowerCase().includes(normalizedQuery) ||
            (item.description?.toLowerCase().includes(normalizedQuery) ?? false)
        )
      : items

  const filteredStandard = filterItems(standardViews)
  const filteredMine = filterItems(createdByMeViews)
  const filteredShared = filterItems(sharedWithMeViews)

  function handlePick(ref: string) {
    setPickerOpen(false)
    setSearchQuery('')
    onSelectFromPicker(ref)
  }

  return (
    <div
      className={cn(
        'border-line flex items-center gap-1 border-b pb-0',
        className
      )}
    >
      <nav
        aria-label="Pinned views"
        className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto"
      >
        {tabs.map((tab, index) => {
          const isActive = tab.ref === activeRef
          return (
            <div
              key={tab.ref}
              draggable={!pending}
              data-slot="pinned-view-tab"
              data-active={isActive ? 'true' : undefined}
              onDragStart={() => setDraggedRef(tab.ref)}
              onDragOver={(event) => {
                if (draggedRef && draggedRef !== tab.ref) event.preventDefault()
              }}
              onDrop={(event) => {
                event.preventDefault()
                if (draggedRef) moveTab(draggedRef, tab.ref)
                setDraggedRef(null)
              }}
              onDragEnd={() => setDraggedRef(null)}
              onKeyDown={(event) => handleTabKeyDown(event, tab.ref, index)}
              className={cn(
                'group relative -mb-px inline-flex shrink-0 items-center border-b-2 text-xs transition-colors',
                isActive
                  ? 'text-fg border-accent-solid font-medium'
                  : 'text-fg-muted hover:text-fg border-transparent',
                draggedRef === tab.ref && 'opacity-50'
              )}
            >
              <Link
                href={tab.href}
                aria-current={isActive ? 'page' : undefined}
                className="inline-flex items-center gap-1.5 py-2 pr-1 pl-2.5 whitespace-nowrap outline-none focus-visible:underline"
              >
                <span>{tab.label}</span>
                {tab.count !== undefined ? (
                  <span className="text-fg-muted text-[0.6875rem] tabular-nums">
                    {tab.count}
                  </span>
                ) : null}
              </Link>
              <button
                type="button"
                disabled={pending}
                aria-label={`Unpin ${tab.label}`}
                onClick={() => onUnpin(tab.ref)}
                className="text-fg-muted hover:bg-filled hover:text-fg mr-1 inline-flex size-5 items-center justify-center rounded-sm opacity-60 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 disabled:opacity-30"
              >
                <X aria-hidden="true" className="size-3" />
              </button>
            </div>
          )
        })}

        <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
          <PopoverTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-fg-muted hover:text-fg -mb-px h-8 shrink-0 gap-1 px-2 text-xs whitespace-nowrap"
              />
            }
          >
            <Plus aria-hidden="true" className="size-3.5" />
            <span>
              Add view ({tabs.length}/{maxPinned})
            </span>
          </PopoverTrigger>
          <PopoverContent
            align="start"
            aria-label="Add view"
            className="w-[min(36rem,calc(100vw-2rem))] gap-3 p-3"
          >
            <div className="relative flex items-center">
              <SearchIcon
                aria-hidden="true"
                className="text-fg-muted pointer-events-none absolute left-2.5 size-3.5"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search views…"
                aria-label="Search views to pin"
                className="border-line-strong bg-raised text-fg placeholder:text-fg-muted w-full rounded-md border py-1.5 pr-2.5 pl-8 text-xs outline-none focus-visible:ring-1 focus-visible:ring-(--console-focus)"
              />
            </div>

            {atLimit ? (
              <p className="text-fg-muted text-xs">
                Maximum of {maxPinned} pinned views reached. Unpin a tab to pin
                another.
              </p>
            ) : null}

            <div className="grid max-h-64 grid-cols-1 gap-3 overflow-y-auto sm:grid-cols-3">
              <PickerColumn
                title="Standard"
                items={filteredStandard}
                pinnedSet={pinnedSet}
                atLimit={atLimit}
                onPick={handlePick}
              />
              <PickerColumn
                title="Created by me"
                items={filteredMine}
                pinnedSet={pinnedSet}
                atLimit={atLimit}
                onPick={handlePick}
              />
              <PickerColumn
                title="Shared with me"
                items={filteredShared}
                pinnedSet={pinnedSet}
                atLimit={atLimit}
                onPick={handlePick}
              />
            </div>

            <div className="border-line flex items-center justify-between border-t pt-2.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setPickerOpen(false)
                  setSearchQuery('')
                  onCreateNewView()
                }}
                className="h-8 gap-1.5 text-xs"
              >
                <Plus aria-hidden="true" className="size-3.5" />
                Create new view
              </Button>
            </div>
          </PopoverContent>
        </Popover>
      </nav>
    </div>
  )
}

function PickerColumn({
  title,
  items,
  pinnedSet,
  atLimit,
  onPick,
}: {
  title: string
  items: readonly AddViewPickerItem[]
  pinnedSet: ReadonlySet<string>
  atLimit: boolean
  onPick: (ref: string) => void
}) {
  return (
    <div className="min-w-0 space-y-1">
      <div className="text-fg-muted flex items-center justify-between px-1.5 text-[0.6875rem] font-semibold tracking-wider uppercase">
        <span>{title}</span>
        <span className="tabular-nums">{items.length}</span>
      </div>
      {items.length === 0 ? (
        <p className="text-fg-muted px-1.5 py-2 text-xs">None</p>
      ) : (
        <ul className="space-y-0.5">
          {items.map((item) => {
            const isPinned = pinnedSet.has(item.ref)
            const disabled = !isPinned && atLimit
            return (
              <li key={item.ref}>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onPick(item.ref)}
                  className="hover:bg-hover flex w-full items-center justify-between gap-2 rounded-md px-1.5 py-1.5 text-left text-xs transition-colors disabled:pointer-events-none disabled:opacity-45"
                >
                  <span className="truncate">{item.label}</span>
                  <span className="text-fg-muted inline-flex shrink-0 items-center gap-1 tabular-nums">
                    {item.count !== undefined ? item.count : null}
                    {isPinned ? (
                      <CheckIcon
                        aria-hidden="true"
                        className="text-accent-fg size-3.5"
                      />
                    ) : null}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
