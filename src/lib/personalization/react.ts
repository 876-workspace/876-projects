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
  'favorite' | 'unfavorite' | 'set-default' | 'clear-default'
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

  useEffect(() => {
    if (!options.resource || typeof BroadcastChannel === 'undefined') return
    const connection = new BroadcastChannel('876-personalization')
    connection.onmessage = (event) => {
      if (event.data?.resource === options.resource)
        options.onExternalChange?.()
    }
    return () => connection.close()
  }, [options.resource, options.onExternalChange])

  async function update(operation: ViewPreferenceAction, ref?: string) {
    if (!options.resource || pending) return
    const before = preference
    setPending(true)
    setPreference({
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
