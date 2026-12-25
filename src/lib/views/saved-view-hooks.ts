'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  SavedViewConflictError,
  type CreateListView,
  type DuplicateListView,
  type ListView,
  type UpdateListView,
} from '@876/projects/list-views'
import {
  EMPTY_VIEW_PREFERENCE,
  MAX_PINNED_VIEWS,
  type ViewPreference,
} from '@876/projects/preferences'

import type { ViewPreferenceAction } from '@/lib/client/view-preferences'

export type { ViewPreferenceAction }

/** A stored preference with its pins filled in; storage may leave them out. */
export type PinnedViewPreference = ViewPreference & {
  pinnedViewRefs: string[]
}

export function withPins(preference: ViewPreference): PinnedViewPreference {
  return { ...preference, pinnedViewRefs: preference.pinnedViewRefs ?? [] }
}

/**
 * The person's favourites, default view and pins for one list. A change shows
 * at once and is put back when it cannot be saved.
 */
export function useViewPreferences(options: {
  resource?: string
  initial?: ViewPreference
  save: (
    resource: string,
    operation: ViewPreferenceAction,
    ref?: string,
    refs?: readonly string[]
  ) => Promise<ViewPreference>
  onError: () => void
  onSaved?: (operation: ViewPreferenceAction) => void
  onExternalChange?: () => void
}) {
  const stored = options.initial ?? EMPTY_VIEW_PREFERENCE
  const initial = useMemo(() => withPins(stored), [stored])
  const [preference, setPreference] = useState(initial)
  const [pending, setPending] = useState(false)
  const state = useRef({ preference: initial, pending: false })
  useEffect(() => {
    state.current = { preference: initial, pending: false }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPreference(initial)
    setPending(false)
  }, [initial, options.resource])

  const { resource, onExternalChange } = options
  useEffect(() => {
    if (!resource || typeof BroadcastChannel === 'undefined') return
    const connection = new BroadcastChannel('876-personalization')
    connection.onmessage = (event) => {
      if (event.data?.resource === resource) onExternalChange?.()
    }
    return () => connection.close()
  }, [resource, onExternalChange])

  async function update(
    operation: ViewPreferenceAction,
    ref?: string,
    refs?: readonly string[]
  ): Promise<boolean> {
    const attempt = state.current
    if (!options.resource || attempt.pending) return false
    const before = attempt.preference
    attempt.pending = true
    setPending(true)
    setPreference(applyPreference(before, operation, ref, refs))
    try {
      const saved = withPins(
        await options.save(options.resource, operation, ref, refs)
      )
      if (state.current !== attempt) return false
      attempt.preference = saved
      setPreference(saved)
      if (typeof BroadcastChannel !== 'undefined') {
        const channel = new BroadcastChannel('876-personalization')
        channel.postMessage({ resource: options.resource })
        channel.close()
      }
      options.onSaved?.(operation)
      return true
    } catch {
      if (state.current === attempt) {
        setPreference(before)
        options.onError()
      }
      return false
    } finally {
      attempt.pending = false
      if (state.current === attempt) setPending(false)
    }
  }
  return { preference, pending, update }
}

function applyPreference(
  before: PinnedViewPreference,
  operation: ViewPreferenceAction,
  ref?: string,
  refs?: readonly string[]
): PinnedViewPreference {
  switch (operation) {
    case 'set-default':
      return { ...before, defaultViewRef: ref ?? null }
    case 'clear-default':
      return !ref || ref === before.defaultViewRef
        ? { ...before, defaultViewRef: null }
        : before
    case 'favorite':
      return ref
        ? {
            ...before,
            favoriteViewRefs: [...new Set([...before.favoriteViewRefs, ref])],
          }
        : before
    case 'unfavorite':
      return {
        ...before,
        favoriteViewRefs: before.favoriteViewRefs.filter(
          (item) => item !== ref
        ),
      }
    case 'pin':
      return ref
        ? {
            ...before,
            pinnedViewRefs: [...new Set([...before.pinnedViewRefs, ref])].slice(
              0,
              MAX_PINNED_VIEWS
            ),
          }
        : before
    case 'unpin':
      return {
        ...before,
        pinnedViewRefs: before.pinnedViewRefs.filter((item) => item !== ref),
      }
    case 'reorder-pins':
      return refs ? { ...before, pinnedViewRefs: [...refs] } : before
  }
}

export type SavedViewOperation =
  'list' | 'create' | 'update' | 'duplicate' | 'delete'

export type SavedViewsApi = {
  list: (resource: string) => Promise<ListView[]>
  create: (input: CreateListView) => Promise<ListView>
  update: (id: string, input: UpdateListView) => Promise<ListView>
  duplicate: (id: string, input?: DuplicateListView) => Promise<ListView>
  remove: (id: string) => Promise<void>
}

/** One list's saved views. Changes show at once and are put back on failure. */
export function useSavedViews(options: {
  resource: string
  initial?: readonly ListView[]
  api: SavedViewsApi
  onError: (operation: SavedViewOperation, error: unknown) => void
}) {
  const [views, setViews] = useState<readonly ListView[]>(options.initial ?? [])
  const [pending, setPending] = useState(false)
  const [loaded, setLoaded] = useState(options.initial !== undefined)
  const { api, onError, resource } = options
  const snapshot = useRef({ resource, initial: options.initial })
  useEffect(() => {
    snapshot.current = { resource, initial: options.initial }
  }, [resource, options.initial])
  const [source, setSource] = useState({ resource, initial: options.initial })
  if (source.resource !== resource || source.initial !== options.initial) {
    setSource({ resource, initial: options.initial })
    setViews(options.initial ?? [])
    setLoaded(options.initial !== undefined)
    setPending(false)
  }
  const hasInitial = options.initial !== undefined

  useEffect(() => {
    if (hasInitial) return
    let active = true
    api
      .list(resource)
      .then((next) => {
        if (active) {
          setViews(next)
          setLoaded(true)
        }
      })
      .catch((error: unknown) => {
        if (active) onError('list', error)
      })
    return () => {
      active = false
    }
  }, [api, resource, hasInitial, onError])

  async function run<T>(
    operation: SavedViewOperation,
    action: () => Promise<T>,
    optimistic?: (current: readonly ListView[]) => readonly ListView[],
    commit?: (result: T, current: readonly ListView[]) => readonly ListView[]
  ): Promise<T | undefined> {
    if (pending) return undefined
    const before = views
    const activeSnapshot = snapshot.current
    setPending(true)
    if (optimistic) setViews(optimistic(before))
    try {
      const result = await action()
      if (snapshot.current !== activeSnapshot) return undefined
      if (operation === 'list') setLoaded(true)
      if (commit) setViews((current) => commit(result, current))
      return result
    } catch (error) {
      if (snapshot.current !== activeSnapshot) return undefined
      setViews(
        error instanceof SavedViewConflictError
          ? replace(error.current)(before)
          : before
      )
      onError(operation, error)
      return undefined
    } finally {
      if (snapshot.current === activeSnapshot) setPending(false)
    }
  }

  const replace = (saved: ListView) => (current: readonly ListView[]) =>
    current.map((item) => (item.id === saved.id ? saved : item))
  const append = (saved: ListView, current: readonly ListView[]) => [
    ...current,
    saved,
  ]
  return {
    views,
    loaded,
    pending,
    refresh: () =>
      run(
        'list',
        () => api.list(resource),
        undefined,
        (next) => next
      ),
    create: (input: CreateListView) =>
      run('create', () => api.create(input), undefined, append),
    update: (id: string, input: Omit<UpdateListView, 'expectedRevision'>) => {
      const view = views.find((item) => item.id === id)
      if (!view) return Promise.resolve(undefined)
      return run(
        'update',
        () => api.update(id, { ...input, expectedRevision: view.revision }),
        (current) =>
          current.map((item) =>
            item.id === id ? { ...item, ...input } : item
          ),
        (saved, current) => replace(saved)(current)
      )
    },
    duplicate: (id: string, input?: DuplicateListView) =>
      run('duplicate', () => api.duplicate(id, input), undefined, append),
    remove: (id: string) =>
      run(
        'delete',
        () => api.remove(id),
        (current) => current.filter((item) => item.id !== id)
      ),
  }
}
