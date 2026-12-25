'use client'

import * as React from 'react'

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return (
    target.isContentEditable ||
    target.closest(
      'input, textarea, select, [contenteditable]:not([contenteditable="false"])'
    ) !== null
  )
}

/**
 * `/` puts the cursor in the search field inside `ref`, unless the person is
 * already typing somewhere or another field has taken the key.
 */
export function useSlashFocus(
  ref: React.RefObject<HTMLElement | null>,
  enabled = true
) {
  React.useEffect(() => {
    if (!enabled) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== '/' || event.defaultPrevented) return
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (isTypingTarget(event.target)) return
      const input = ref.current?.querySelector('input')
      if (!input || input.disabled) return
      event.preventDefault()
      input.focus()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [ref, enabled])
}
