'use client'

import * as React from 'react'

/**
 * For an editor that posts its state in a hidden input: tells the form around
 * it when that value changes, as a field would. Adding, moving and removing
 * fire no native event, so the unsaved-changes guard would not see them.
 */
export function useAnnounceEdit(value: string) {
  const ref = React.useRef<HTMLInputElement>(null)
  const announced = React.useRef(value)
  React.useEffect(() => {
    if (announced.current === value) return
    announced.current = value
    ref.current?.dispatchEvent(new Event('input', { bubbles: true }))
  }, [value])
  return ref
}
