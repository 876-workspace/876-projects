'use client'

import { useEffect, useEffectEvent, useState } from 'react'
import { toast } from 'sonner'
import type {
  CompletedScope,
  CompletedScopeOption,
} from '@876/projects/contracts'
import { MAX_PINNED_VIEWS } from '@876/projects/preferences'
import { MoreHorizontalIcon, PinIcon, Star } from '@/components/ui/icons'
import { buttonVariants } from '@/design-system/primitives/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/design-system/overlays/dropdown-menu'
import {
  fetchViewPreference,
  updateViewPreference,
} from '@/lib/client/view-preferences'
import {
  EMPTY_VIEW_PREFERENCE,
  type ViewPreference,
} from '@/lib/personalization/views'
import { cn } from '@/lib/utils'

const RESOURCE = 'home.completed'

type PreferenceChange = 'pin' | 'unpin' | 'set-default'

function viewRef(scope: CompletedScope) {
  return scope.startsWith('team:')
    ? `system:team-${scope.slice('team:'.length)}`
    : `system:${scope}`
}

/** The stored default when the viewer can still pick it, else the server's. */
export function defaultCompletedScope(
  options: readonly CompletedScopeOption[],
  preference: ViewPreference
): CompletedScope | undefined {
  const stored = options.find(
    (option) => viewRef(option.value) === preference.defaultViewRef
  )
  return (stored ?? options[0])?.value
}

/** Pins and the default tab, read once when the card mounts. */
export function useCompletedViewPreference(
  enabled: boolean,
  onStored: (stored: ViewPreference) => void
) {
  const [preference, setPreference] = useState(EMPTY_VIEW_PREFERENCE)
  const [loading, setLoading] = useState(enabled)
  const [saving, setSaving] = useState(false)
  const applyStored = useEffectEvent(onStored)

  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    void fetchViewPreference(RESOURCE, controller.signal)
      .then((stored) => {
        if (controller.signal.aborted) return
        setPreference(stored)
        applyStored(stored)
      })
      // Without a stored choice the server's default stands.
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [enabled])

  async function update(change: PreferenceChange, scope: CompletedScope) {
    setSaving(true)
    try {
      setPreference(
        await updateViewPreference(RESOURCE, change, viewRef(scope))
      )
    } catch {
      toast.error('Could not save view preference')
    } finally {
      setSaving(false)
    }
  }

  return { preference, pending: loading || saving, update }
}

export function RecentlyCompletedTabs({
  options,
  selected,
  preference,
  pending,
  onChoose,
  onUpdate,
}: {
  options: readonly CompletedScopeOption[]
  selected: CompletedScope
  preference: ViewPreference
  pending: boolean
  onChoose: (scope: CompletedScope) => void
  onUpdate: (change: PreferenceChange, scope: CompletedScope) => void
}) {
  if (!options.length) return null
  const pinnedRefs = preference.pinnedViewRefs ?? []
  const pinned = pinnedRefs.flatMap((ref) =>
    options.filter((option) => viewRef(option.value) === ref)
  )
  const rest = options.filter((option) => !pinned.includes(option))
  // A chosen overflow view joins the row, so the selection always shows.
  const tabs = [
    ...pinned,
    ...rest.filter(
      (option) => option.placement === 'tab' || option.value === selected
    ),
  ]
  const more = rest.filter((option) => option.placement === 'overflow')
  const shown = [...pinned, ...rest.filter((option) => !more.includes(option))]

  function menuRow(option: CompletedScopeOption) {
    const ref = viewRef(option.value)
    const isPinned = pinnedRefs.includes(ref)
    const isDefault = preference.defaultViewRef === ref
    const pinLabel = `${isPinned ? 'Unpin' : 'Pin'} ${option.label}`
    const defaultLabel = isDefault
      ? `${option.label} is your default`
      : `Set ${option.label} as default`
    return (
      <div key={option.value} className="flex items-center">
        <DropdownMenuItem
          className={cn(
            'h-11 min-w-0 flex-1',
            selected === option.value && 'bg-accent-soft font-medium'
          )}
          onClick={() => onChoose(option.value)}
        >
          <span className="truncate">{option.label}</span>
        </DropdownMenuItem>
        <DropdownMenuItem
          aria-label={pinLabel}
          title={pinLabel}
          disabled={
            pending || (!isPinned && pinnedRefs.length >= MAX_PINNED_VIEWS)
          }
          closeOnClick={false}
          nativeButton
          render={<button type="button" />}
          onClick={() => onUpdate(isPinned ? 'unpin' : 'pin', option.value)}
          className="size-11 shrink-0 justify-center px-0"
        >
          <PinIcon
            aria-hidden="true"
            className={cn('size-4', isPinned && '!text-accent-fg')}
          />
        </DropdownMenuItem>
        <DropdownMenuItem
          aria-label={defaultLabel}
          title={defaultLabel}
          disabled={pending || isDefault}
          closeOnClick={false}
          nativeButton
          render={<button type="button" />}
          onClick={() => onUpdate('set-default', option.value)}
          className="size-11 shrink-0 justify-center px-0"
        >
          <Star
            aria-hidden="true"
            className={cn(
              'size-4',
              isDefault ? '!text-accent-fg' : 'fill-none stroke-current'
            )}
          />
        </DropdownMenuItem>
      </div>
    )
  }

  return (
    <div className="flex max-w-full min-w-0 items-center gap-1">
      <div
        role="group"
        aria-label="Completed issues scope"
        // The padding keeps focus rings from being clipped by the scroller.
        className="flex min-w-0 gap-1 overflow-x-auto p-0.5"
      >
        {tabs.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected === option.value}
            onClick={() => onChoose(option.value)}
            className={cn(
              buttonVariants({
                variant: selected === option.value ? 'secondary' : 'ghost',
                size: 'sm',
              }),
              'h-11 shrink-0'
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label="More completed views"
          className={cn(
            buttonVariants({ variant: 'ghost', size: 'icon-sm' }),
            'size-11 shrink-0'
          )}
        >
          <MoreHorizontalIcon aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="w-[min(280px,calc(100vw-32px))]"
        >
          {more.map(menuRow)}
          {more.length && shown.length ? <DropdownMenuSeparator /> : null}
          {shown.map(menuRow)}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
