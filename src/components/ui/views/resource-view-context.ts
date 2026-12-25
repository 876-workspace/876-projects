import * as React from 'react'

import type { ResourceViewController } from './use-resource-view'

export const ResourceViewContext =
  React.createContext<ResourceViewController | null>(null)

/** The page's resource view, or `null` outside a `ResourceViewProvider`. */
export function useOptionalResourceView(): ResourceViewController | null {
  return React.useContext(ResourceViewContext)
}
