'use client'

/**
 * Whether focus is inside an adaptive form now (Phase 6). The phone dock
 * steps away while it is, and `<html data-form-focus>` moves the form bar
 * onto the keyboard's edge. Module state: there is one document.
 */
let focused = false
const watchers = new Set<() => void>()

export function isFormFocused(): boolean {
  return focused
}

export function setFormFocused(next: boolean) {
  if (focused === next) return
  focused = next
  if (typeof document !== 'undefined') {
    if (next) document.documentElement.dataset.formFocus = 'true'
    else delete document.documentElement.dataset.formFocus
  }
  for (const watcher of watchers) watcher()
}

export function subscribeFormFocus(watcher: () => void): () => void {
  watchers.add(watcher)
  return () => {
    watchers.delete(watcher)
  }
}
