'use client'

import { useEffect, useState } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import {
  useViewPreferences,
  type ViewPreferenceAction,
} from '@/lib/views/saved-view-hooks'
import {
  resourceKeySchema,
  type ViewPreference,
} from '@876/projects/preferences'
import {
  toViewRef,
  viewParamValue,
  type ViewMenuItem,
  type ViewRef,
} from '../lib/view-menu'

export type { ViewPreference, ViewPreferenceAction }

export type ViewPreferenceSaver = (
  resource: string,
  operation: ViewPreferenceAction,
  ref?: string,
  refs?: readonly string[]
) => Promise<ViewPreference>

/** Reads and saves view preferences. Without a saver, stars are hidden. */
export type ViewPreferenceHost = {
  savePreference: ViewPreferenceSaver
  /** Reads the person's preference when the page did not pass `initialPreference`. */
  loadPreference?: (resource: string) => Promise<ViewPreference>
  onPreferenceError?: () => void
  onPreferenceSaved?: (operation: ViewPreferenceAction) => void
  onPreferenceExternalChange?: () => void
}

export type ViewMenuSectionKey = 'favourites' | 'standard' | 'mine' | 'shared'

export type ViewMenuSection = {
  key: ViewMenuSectionKey
  label: string
  views: readonly ViewMenuItem[]
}

export type UseViewHeadingOptions = {
  standardViews: readonly ViewMenuItem[]
  /** Saved views; `owned` ones list under "My views", the rest under "Shared with me". */
  savedViews?: readonly ViewMenuItem[]
  /** Selected ref, or a bare value under a plain `paramKey`. */
  value?: string
  /** The resource's default view, written as an absent parameter. */
  defaultRef: string
  /** `view` for lists on 876 Views; `status` (or another key) for plain-value lists (D06). */
  paramKey?: string
  basePath?: string
  /** A `resourceKeySchema` key; enables favourites and the default view. */
  resource?: string
  initialPreference?: ViewPreference
  /** Resource lists already own their preference state. Standalone menus use the host. */
  preferenceControl?: {
    value: ViewPreference
    pending: boolean
    toggleFavourite: (ref: string) => Promise<void>
    setDefault: (ref: string) => Promise<void>
    clearDefault: () => Promise<void>
  }
} & Partial<ViewPreferenceHost>

/** Search shows at this many views or more (D07). */
export const VIEW_SEARCH_THRESHOLD = 8

const CURSOR_PARAMS = [
  'after',
  'before',
  'starting_after',
  'ending_before',
  'cursor',
  'beforeCursor',
] as const
const VIEW_OVERRIDE_PARAMS = [
  'filter',
  'sort',
  'columns',
  'group',
  'density',
  'wrapText',
  'layout',
] as const
const EMPTY_PREFERENCE: ViewPreference = {
  defaultViewRef: null,
  favoriteViewRefs: [],
  pinnedViewRefs: [],
}

async function unavailableSave(): Promise<ViewPreference> {
  throw new Error('View preferences are not connected')
}

function noop() {}

/**
 * Behaviour of every view menu: selection, sections, links, search, favourites
 * and the default view. `ViewHeading` renders it.
 */
export function useViewHeading({
  standardViews,
  savedViews = [],
  value,
  defaultRef,
  paramKey = 'view',
  basePath,
  resource,
  initialPreference,
  preferenceControl,
  savePreference,
  loadPreference,
  onPreferenceError,
  onPreferenceSaved,
  onPreferenceExternalChange,
}: UseViewHeadingOptions) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [search, setSearch] = useState('')

  const validResource =
    resource && resourceKeySchema.safeParse(resource).success
      ? resource
      : undefined
  const standalone =
    !preferenceControl && Boolean(validResource && savePreference)
  const enabled = Boolean(preferenceControl) || standalone
  const loader = standalone && !initialPreference ? loadPreference : undefined

  const [loaded, setLoaded] = useState<ViewPreference>()
  useEffect(() => {
    if (!loader || !validResource) return
    let active = true
    loader(validResource)
      .then((next) => {
        if (active) setLoaded(next)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [loader, validResource])

  const preferences = useViewPreferences({
    resource: standalone ? validResource : undefined,
    initial: initialPreference ?? loaded,
    save: savePreference ?? unavailableSave,
    onError: onPreferenceError ?? noop,
    onSaved: onPreferenceSaved,
    onExternalChange: onPreferenceExternalChange,
  })
  const preference =
    preferenceControl?.value ??
    (standalone ? preferences.preference : EMPTY_PREFERENCE)

  const allViews = [...standardViews, ...savedViews]
  const known = (ref: string | null | undefined): ref is ViewRef =>
    Boolean(ref && allViews.some((view) => view.ref === ref))

  const resourceDefault: ViewRef | undefined = known(toViewRef(defaultRef))
    ? toViewRef(defaultRef)
    : allViews[0]?.ref
  // A default that names a view no longer offered is ignored (pruned).
  const personalDefault = known(preference.defaultViewRef)
    ? preference.defaultViewRef
    : undefined
  const fallback = personalDefault ?? resourceDefault
  const requested = value ?? searchParams.get(paramKey) ?? undefined
  const requestedRef = requested ? toViewRef(requested) : undefined
  const selectedRef = known(requestedRef) ? requestedRef : fallback
  const selected = allViews.find((view) => view.ref === selectedRef)

  /** A link to `ref` that keeps `q` and clears cursors; the default is an absent parameter. */
  function hrefFor(ref: ViewRef): string {
    const item = allViews.find((view) => view.ref === ref)
    if (item?.href) return item.href
    const params = new URLSearchParams(searchParams.toString())
    for (const key of CURSOR_PARAMS) params.delete(key)
    if (paramKey === 'view')
      for (const key of VIEW_OVERRIDE_PARAMS) params.delete(key)
    if (!preferenceControl && !personalDefault && ref === resourceDefault)
      params.delete(paramKey)
    else params.set(paramKey, viewParamValue(ref, paramKey))
    const query = params.toString()
    const target = basePath ?? pathname
    return query ? `${target}?${query}` : target
  }

  const favouriteRefs = new Set(preference.favoriteViewRefs)
  const isFavourite = (ref: ViewRef) => enabled && favouriteRefs.has(ref)
  const isDefault = (ref: ViewRef) => enabled && personalDefault === ref

  const needle = search.trim().toLowerCase()
  const matches = (view: ViewMenuItem) =>
    !needle ||
    view.label.toLowerCase().includes(needle) ||
    Boolean(view.headingLabel?.toLowerCase().includes(needle))

  const favourites = allViews.filter((view) => isFavourite(view.ref))
  const rest = (views: readonly ViewMenuItem[]) =>
    views.filter((view) => !isFavourite(view.ref))
  const menuStandard = standardViews.filter(
    (view) => view.placement !== 'footer'
  )
  const sections: ViewMenuSection[] = (
    [
      { key: 'favourites', label: 'Favourites', views: favourites },
      { key: 'standard', label: 'Standard views', views: rest(menuStandard) },
      {
        key: 'mine',
        label: 'My views',
        views: rest(savedViews.filter((view) => view.owned)),
      },
      {
        key: 'shared',
        label: 'Shared with me',
        views: rest(savedViews.filter((view) => !view.owned)),
      },
    ] satisfies ViewMenuSection[]
  )
    .map((section) => ({ ...section, views: section.views.filter(matches) }))
    .filter((section) => section.views.length > 0)
  const footerViews = rest(
    standardViews.filter((view) => view.placement === 'footer')
  ).filter(matches)

  return {
    selected,
    sections,
    footerViews,
    hrefFor,
    viewCount: allViews.length,
    searchable: allViews.length >= VIEW_SEARCH_THRESHOLD,
    search,
    setSearch,
    preferencesEnabled: enabled,
    pending: preferenceControl?.pending ?? preferences.pending,
    isFavourite,
    toggleFavourite: (ref: ViewRef) =>
      preferenceControl
        ? preferenceControl.toggleFavourite(ref)
        : enabled
          ? preferences.update(
              isFavourite(ref) ? 'unfavorite' : 'favorite',
              ref
            )
          : Promise.resolve(),
    isDefault,
    toggleDefault: (ref: ViewRef) => {
      if (!enabled) return Promise.resolve()
      if (preferenceControl)
        return isDefault(ref)
          ? preferenceControl.clearDefault()
          : preferenceControl.setDefault(ref)
      return isDefault(ref)
        ? preferences.update('clear-default')
        : preferences.update('set-default', ref)
    },
  }
}

export type ViewHeadingState = ReturnType<typeof useViewHeading>
