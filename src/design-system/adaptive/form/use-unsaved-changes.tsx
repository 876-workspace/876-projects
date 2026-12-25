'use client'

import * as React from 'react'
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime'

import { Overlay } from '../overlay/overlay'

/** The key this module adds to `history.state`; Next's own keys are kept. */
export const UNSAVED_GUARD_KEY = '__unsavedGuard'

function guardKey(): string | undefined {
  const state: unknown = window.history.state
  if (state && typeof state === 'object' && UNSAVED_GUARD_KEY in state) {
    const key = (state as Record<string, unknown>)[UNSAVED_GUARD_KEY]
    return typeof key === 'string' ? key : undefined
  }
  return undefined
}

function pushGuard(key: string) {
  const state: unknown = window.history.state
  window.history.pushState(
    {
      ...(state && typeof state === 'object' ? state : {}),
      [UNSAVED_GUARD_KEY]: key,
    },
    ''
  )
}

/** Goes `delta` entries through history, then runs `then`. */
function goThen(delta: number, then?: () => void) {
  if (then) {
    const onPopState = () => {
      window.removeEventListener('popstate', onPopState)
      then()
    }
    window.addEventListener('popstate', onPopState)
  }
  window.history.go(delta)
}

/**
 * Runs `then` after the next popstate (the closing confirmation popping its
 * own entry), or after a short wait when none comes.
 */
function afterOverlayPop(then: () => void) {
  let done = false
  const run = () => {
    if (done) return
    done = true
    window.removeEventListener('popstate', run)
    window.clearTimeout(timer)
    then()
  }
  window.addEventListener('popstate', run)
  const timer = window.setTimeout(run, 400)
}

/** A same-document link the guard should hold back, or null. */
function leavingLink(event: MouseEvent): HTMLAnchorElement | null {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  )
    return null
  const target = event.target instanceof Element ? event.target : null
  const link = target?.closest<HTMLAnchorElement>('a[href]')
  if (!link || (link.target && link.target !== '_self') || link.download)
    return null
  const url = new URL(link.href, window.location.href)
  if (url.origin !== window.location.origin) return null
  if (
    url.pathname === window.location.pathname &&
    url.search === window.location.search
  )
    return null
  return link
}

type Pending =
  | { via: 'link'; href: string }
  | { via: 'back' }
  | { via: 'call'; proceed: () => void }

export type UnsavedChanges = {
  dirty: boolean
  /** Spread on the `<form>`: marks it dirty on any edit, and `data-dirty`. */
  formProps: {
    'data-dirty'?: 'true'
    onInput: () => void
    onChange: () => void
  }
  /** Mark the form dirty, for controls that fire no native input event. */
  markDirty: () => void
  /** Forget the edits, for after a successful save (before navigating). */
  markClean: () => void
  /** Runs `proceed` now, or after "Discard" when the form is dirty. */
  requestLeave: (proceed: () => void) => void
  /** The "Discard changes?" confirmation; render it once in the form. */
  prompt: React.ReactNode
}

let sequence = 0

/**
 * Unsaved changes on a form (Phase 6, D11). While the form is dirty: the
 * `<form>` carries `data-dirty="true"`; leaving by a link (the top bar's back,
 * Cancel, the dock), by `requestLeave` or by the browser's back asks
 * "Discard changes?" first; and `beforeunload` warns. Back works through one
 * history entry pushed while dirty, which keeps Next's state.
 */
export function useUnsavedChanges(): UnsavedChanges {
  const router = React.useContext(AppRouterContext)
  const [dirty, setDirty] = React.useState(false)
  const [pending, setPending] = React.useState<Pending | null>(null)
  const dirtyRef = React.useRef(false)
  const keyRef = React.useRef<string | null>(null)
  /** True while the confirmation closes and pops its own entry. */
  const settlingRef = React.useRef(false)

  const markDirty = React.useCallback(() => {
    if (dirtyRef.current) return
    dirtyRef.current = true
    // A native control fires `input` before `change`; a re-render between
    // them would reset a controlled value before its own handler reads it.
    queueMicrotask(() => {
      if (dirtyRef.current) setDirty(true)
    })
  }, [])
  const markClean = React.useCallback(() => {
    dirtyRef.current = false
    setDirty(false)
  }, [])

  const navigate = React.useCallback(
    (href: string) => {
      if (router) router.push(href)
      else window.location.assign(href)
    },
    [router]
  )

  // The guard entry: pushed once when the form turns dirty.
  React.useEffect(() => {
    if (!dirty) return
    if (keyRef.current === null) {
      sequence += 1
      keyRef.current = `unsaved#${sequence}`
    }
    const key = keyRef.current
    if (guardKey() !== key) pushGuard(key)

    const onPopState = () => {
      if (!dirtyRef.current || settlingRef.current) return
      if (guardKey() === key) return
      // Back left the guard entry: ask before going further.
      setPending((current) => current ?? { via: 'back' })
    }
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return
      event.preventDefault()
      event.returnValue = ''
    }
    const onClick = (event: MouseEvent) => {
      if (!dirtyRef.current) return
      const link = leavingLink(event)
      if (!link) return
      event.preventDefault()
      event.stopPropagation()
      setPending({ via: 'link', href: link.getAttribute('href') ?? link.href })
    }
    window.addEventListener('popstate', onPopState)
    window.addEventListener('beforeunload', onBeforeUnload)
    document.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('popstate', onPopState)
      window.removeEventListener('beforeunload', onBeforeUnload)
      document.removeEventListener('click', onClick, true)
    }
  }, [dirty])

  const requestLeave = React.useCallback((proceed: () => void) => {
    if (!dirtyRef.current) {
      proceed()
      return
    }
    setPending({ via: 'call', proceed })
  }, [])

  const discard = React.useCallback(() => {
    const current = pending
    setPending(null)
    dirtyRef.current = false
    setDirty(false)
    if (!current) return
    const key = keyRef.current
    // The confirmation pops its own history entry as it closes; go on from
    // the page's entry after that.
    settlingRef.current = true
    afterOverlayPop(() => {
      settlingRef.current = false
      if (current.via === 'back') {
        // Back already left the guard: carry on to where back was going.
        goThen(-1)
        return
      }
      const go =
        current.via === 'link'
          ? () => navigate(current.href)
          : () => current.proceed()
      // Drop the guard entry first, so history reads page → next page.
      if (key !== null && guardKey() === key) goThen(-1, go)
      else go()
    })
  }, [navigate, pending])

  const keep = React.useCallback(() => {
    const current = pending
    setPending(null)
    if (current?.via !== 'back') return
    // Back popped the guard; put it back once the confirmation is gone.
    const key = keyRef.current
    settlingRef.current = true
    afterOverlayPop(() => {
      settlingRef.current = false
      if (dirtyRef.current && key && guardKey() !== key) pushGuard(key)
    })
  }, [pending])

  const prompt = (
    <Overlay
      id="form.discard"
      intent="confirm"
      open={pending !== null}
      onOpenChange={(open) => {
        if (!open) keep()
      }}
      title="Discard changes?"
      description="Your edits on this form have not been saved."
      cancelLabel="Keep editing"
      submit={{ label: 'Discard', destructive: true, onSelect: discard }}
    />
  )

  return {
    dirty,
    formProps: {
      ...(dirty ? { 'data-dirty': 'true' as const } : {}),
      onInput: markDirty,
      onChange: markDirty,
    },
    markDirty,
    markClean,
    requestLeave,
    prompt,
  }
}
