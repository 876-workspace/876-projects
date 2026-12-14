'use client'

import {
  createContext,
  createElement,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import type { ViewPreference } from './views'

export type ViewPreferenceAction =
  'favorite' | 'unfavorite' | 'set-default' | 'clear-default' | 'pin' | 'unpin'
const EMPTY: ViewPreference = { defaultViewRef: null, favoriteViewRefs: [] }
const PersonalizationContext = createContext<
  Readonly<Record<string, ViewPreference>>
>({})

export function PersonalizationProvider({
  initialViews,
  children,
}: {
  initialViews: Readonly<Record<string, ViewPreference>>
  children: ReactNode
}) {
  return createElement(
    PersonalizationContext.Provider,
    { value: initialViews },
    children
  )
}

export function useViewPreferences(options: {
  resource?: string
  initial?: ViewPreference
  save: (
    resource: string,
    operation: ViewPreferenceAction,
    ref?: string
  ) => Promise<ViewPreference>
  load?: (resource: string, signal: AbortSignal) => Promise<ViewPreference>
  onError: () => void
  onSaved?: (operation: ViewPreferenceAction) => void
  onExternalChange?: () => void
}) {
  const initialViews = useContext(PersonalizationContext)
  const initial =
    options.initial ??
    (options.resource ? initialViews[options.resource] : undefined) ??
    EMPTY
  const [preference, setPreference] = useState(initial)
  const [pending, setPending] = useState(false)
  useEffect(() => {
    setPreference(initial)
  }, [initial])

  const { initial: serverInitial, resource, load, onExternalChange } = options
  useEffect(() => {
    if (
      pending ||
      serverInitial ||
      !resource ||
      !load ||
      resource.endsWith('.density')
    )
      return
    const controller = new AbortController()
    void load(resource, controller.signal)
      .then((stored) => {
        if (!controller.signal.aborted) setPreference(stored)
      })
      .catch(() => {})
    return () => controller.abort()
  }, [serverInitial, resource, load, pending])

  useEffect(() => {
    if (!resource || typeof BroadcastChannel === 'undefined') return
    const connection = new BroadcastChannel('876-personalization')
    const controller = new AbortController()
    connection.onmessage = (event) => {
      if (event.data?.resource !== resource) return
      onExternalChange?.()
      if (load && !serverInitial && !resource.endsWith('.density'))
        void load(resource, controller.signal)
          .then((stored) => {
            if (!controller.signal.aborted) setPreference(stored)
          })
          .catch(() => {})
    }
    return () => {
      controller.abort()
      connection.close()
    }
  }, [resource, onExternalChange, load, serverInitial])

  async function update(operation: ViewPreferenceAction, ref?: string) {
    if (!options.resource || pending) return
    const before = preference
    setPending(true)
    setPreference({
      ...before,
      ...(ref && operation === 'pin'
        ? { pinnedViewRefs: [...new Set([...(before.pinnedViewRefs ?? []), ref])] }
        : ref && operation === 'unpin'
          ? { pinnedViewRefs: before.pinnedViewRefs?.filter((pin) => pin !== ref) ?? [] }
          : {}),
      defaultViewRef:
        operation === 'set-default'
          ? (ref ?? null)
          : operation === 'clear-default'
            ? null
            : before.defaultViewRef,
      favoriteViewRefs:
        operation === 'favorite' && ref
          ? [...new Set([...before.favoriteViewRefs, ref])]
          : operation === 'unfavorite'
            ? before.favoriteViewRefs.filter((item) => item !== ref)
            : before.favoriteViewRefs,
    })
    try {
      const saved = await options.save(options.resource, operation, ref)
      setPreference(saved)
      if (typeof BroadcastChannel !== 'undefined') {
        const channel = new BroadcastChannel('876-personalization')
        channel.postMessage({ resource: options.resource })
        channel.close()
      }
      options.onSaved?.(operation)
    } catch {
      setPreference(before)
      options.onError()
    } finally {
      setPending(false)
    }
  }
  return { preference, pending, update }
}
