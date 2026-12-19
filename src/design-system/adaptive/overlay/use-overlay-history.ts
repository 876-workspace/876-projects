'use client'

import { useCallback, useEffect, useRef } from 'react'

import type { OverlayIntent } from './types'

/** Keys this module adds to `history.state`; Next's own keys are kept. */
export const OVERLAY_ID_KEY = '__overlay'
export const OVERLAY_ENTRY_KEY = '__overlayKey'

type OpenEntry = {
  id: string
  key: string
  intent: OverlayIntent
  modal: boolean
  close: () => void
}

/** Open overlays, oldest first. Module state: there is one document. */
const openEntries: OpenEntry[] = []
/** A close whose `history.back()` waits a tick, so a remount can keep the entry. */
const pendingBacks = new Map<
  string,
  { key: string; timer: ReturnType<typeof setTimeout> }
>()
let sequence = 0
const openWatchers = new Set<() => void>()

function notifyOpen() {
  for (const watcher of openWatchers) watcher()
}

/** Whether a modal overlay (sheet, dialog, full screen) is open now. */
export function isModalOverlayOpen(): boolean {
  return openEntries.some((entry) => entry.modal)
}

/** Calls `watcher` whenever an overlay opens or closes. */
export function subscribeOpenOverlays(watcher: () => void): () => void {
  openWatchers.add(watcher)
  return () => {
    openWatchers.delete(watcher)
  }
}

function currentEntryKey(): string | undefined {
  const state: unknown = window.history.state
  if (state && typeof state === 'object' && OVERLAY_ENTRY_KEY in state) {
    const key = (state as Record<string, unknown>)[OVERLAY_ENTRY_KEY]
    return typeof key === 'string' ? key : undefined
  }
  return undefined
}

function stateWith(id: string, key: string) {
  const state: unknown = window.history.state
  return {
    ...(state && typeof state === 'object' ? state : {}),
    [OVERLAY_ID_KEY]: id,
    [OVERLAY_ENTRY_KEY]: key,
  }
}

/**
 * O6: one modal overlay at a time. Opening a modal closes the ones already
 * open, except a confirmation opened from inside a form. Returns the entries
 * it closed.
 */
function closeOthersFor(intent: OverlayIntent, modal: boolean): OpenEntry[] {
  if (!modal) return []
  const modals = openEntries.filter((entry) => entry.modal)
  const top = modals.at(-1)
  if (!top) return []
  if (intent === 'confirm' && top.intent === 'form') return []
  for (const entry of modals) {
    openEntries.splice(openEntries.indexOf(entry), 1)
    entry.close()
  }
  notifyOpen()
  return modals
}

/** Test helper: the ids of the overlays this module counts as open. */
export function openOverlayIds(): string[] {
  return openEntries.map((entry) => entry.id)
}

/**
 * D11: back closes the top overlay first.
 *
 * Opening pushes one history entry that keeps Next's state; a popstate that
 * leaves that entry closes the overlay; closing in the UI pops the entry if
 * it is still current. Reload never reopens an overlay (its open state lives
 * in React), and forward onto an overlay entry does not reopen it. With
 * `modal`, opening also closes the other modal overlays (O6), taking over
 * their history entry instead of adding one.
 */
export function useOverlayHistory(
  id: string,
  open: boolean,
  close: () => void,
  options: { intent?: OverlayIntent; modal?: boolean } = {}
) {
  const { intent = 'quick-edit', modal = true } = options
  const closeRef = useRef(close)
  useEffect(() => {
    closeRef.current = close
  }, [close])
  const keyRef = useRef<string | null>(null)
  const leavingRef = useRef(false)

  useEffect(() => {
    if (!open) return

    let key: string
    const pending = pendingBacks.get(id)
    if (pending && currentEntryKey() === pending.key) {
      // Reopened (or remounted under Strict Mode) before the deferred back:
      // keep the entry that is already there.
      clearTimeout(pending.timer)
      key = pending.key
    } else {
      sequence += 1
      key = `${id}#${sequence}`
      const closed = closeOthersFor(intent, modal)
      const current = currentEntryKey()
      const takeOver =
        current !== undefined && closed.some((entry) => entry.key === current)
      if (takeOver) window.history.replaceState(stateWith(id, key), '')
      else window.history.pushState(stateWith(id, key), '')
    }
    pendingBacks.delete(id)
    keyRef.current = key
    leavingRef.current = false

    const entry: OpenEntry = {
      id,
      key,
      intent,
      modal,
      close: () => closeRef.current(),
    }
    openEntries.push(entry)
    notifyOpen()

    const onPopState = () => {
      if (currentEntryKey() !== key) closeRef.current()
    }
    window.addEventListener('popstate', onPopState)

    return () => {
      window.removeEventListener('popstate', onPopState)
      const index = openEntries.indexOf(entry)
      if (index !== -1) {
        openEntries.splice(index, 1)
        notifyOpen()
      }
      keyRef.current = null
      // `leave` already went back.
      if (leavingRef.current || currentEntryKey() !== key) return
      const timer = setTimeout(() => {
        pendingBacks.delete(id)
        if (currentEntryKey() === key) window.history.back()
      }, 0)
      pendingBacks.set(id, { key, timer })
    }
  }, [id, open, intent, modal])

  /**
   * Close the overlay and then go somewhere else, for a link inside it: pop
   * the overlay's entry first, then navigate, so history reads page → new
   * page with no overlay entry left between them. (Navigating first and
   * popping after would let Next's popstate restore cancel the navigation.)
   */
  const leave = useCallback((navigate: () => void) => {
    const key = keyRef.current
    if (key !== null && currentEntryKey() === key) {
      leavingRef.current = true
      const onPopState = () => {
        window.removeEventListener('popstate', onPopState)
        navigate()
      }
      window.addEventListener('popstate', onPopState)
      window.history.back()
    } else {
      navigate()
    }
    closeRef.current()
  }, [])

  return { leave }
}
