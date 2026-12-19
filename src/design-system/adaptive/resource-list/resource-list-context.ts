'use client'

import * as React from 'react'

import type { PageAction } from '../actions/types'
import type { ResourceListCopy, ResourceListFooterInfo } from './types'

export type ResourceListContextValue = {
  /** The list's resource key, such as `console.users`. */
  resource: string
  copy: ResourceListCopy
  /** The header's secondary actions on compact: the Display sheet shows them. */
  secondary: readonly PageAction[]
  setSecondary: (actions: readonly PageAction[]) => void
  displayOpen: boolean
  setDisplayOpen: (open: boolean) => void
  footer: ResourceListFooterInfo | null
  setFooter: (footer: ResourceListFooterInfo | null) => void
}

export const ResourceListContext =
  React.createContext<ResourceListContextValue | null>(null)

/** The enclosing `ResourceList.Root`, or null outside one. */
export function useOptionalResourceList() {
  return React.useContext(ResourceListContext)
}

export function useResourceList(): ResourceListContextValue {
  const list = React.useContext(ResourceListContext)
  if (!list) throw new Error('ResourceList parts need a ResourceList.Root.')
  return list
}

/**
 * `pills` inside `ResourceList.Controls` on compact: the saved-views bar
 * draws the Filter and Display pills instead of its filter chips.
 */
export const ListControlsModeContext = React.createContext<'chips' | 'pills'>(
  'chips'
)

/**
 * Publishes what the footer shows from the body that is mounted; cleared
 * when that body unmounts.
 */
export function usePublishListFooter(info: ResourceListFooterInfo | null) {
  const list = useOptionalResourceList()
  const setFooter = list?.setFooter
  const key = JSON.stringify(info)
  React.useEffect(() => {
    if (!setFooter) return
    setFooter(JSON.parse(key) as ResourceListFooterInfo | null)
  }, [setFooter, key])
  React.useEffect(() => {
    if (!setFooter) return
    return () => setFooter(null)
  }, [setFooter])
}
