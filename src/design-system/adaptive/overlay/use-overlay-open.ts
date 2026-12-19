'use client'

import * as React from 'react'

/**
 * An overlay's open state, controlled by `open`/`onOpenChange` when given
 * and held here otherwise. Overlays opened by id from a page action (D05)
 * leave both out: the `Overlay` listens for its id and calls the setter.
 */
export function useOverlayOpen(
  open: boolean | undefined,
  onOpenChange: ((open: boolean) => void) | undefined
): [boolean, (open: boolean) => void] {
  const [own, setOwn] = React.useState(false)
  const controlled = open !== undefined
  const set = React.useCallback(
    (next: boolean) => {
      if (!controlled) setOwn(next)
      onOpenChange?.(next)
    },
    [controlled, onOpenChange]
  )
  return [controlled ? open : own, set]
}
