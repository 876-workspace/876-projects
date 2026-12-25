'use client'

import * as React from 'react'

import type { ResourceListCopy, ResourceListFooterInfo } from './types'

export type ResourceListContextValue = {
  copy: ResourceListCopy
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
