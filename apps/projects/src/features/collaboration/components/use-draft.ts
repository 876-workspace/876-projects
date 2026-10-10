'use client'

import type { RichDocFieldValue } from '@876/projects-ui/richdoc/field'
import { parseStoredRichDoc } from '@876/projects-ui/richdoc/format'
import { useCallback, useEffect, useRef, useState } from 'react'

import {
  clearDraft,
  draftEqualsInitial,
  isDraftStale,
  loadDraft,
  saveDraft,
  type DraftScope,
  type DraftStorage,
  type PlanWikiDraft,
} from '../drafts'

export type DraftStatus = 'disabled' | 'clean' | 'saved' | 'error'

function browserStorage(): DraftStorage | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function toDraftValue(value: RichDocFieldValue): PlanWikiDraft['value'] {
  return value.contentFormat === 'markdown'
    ? { contentFormat: 'markdown', body: value.body }
    : { contentFormat: 'richdoc', content: value.content }
}

/**
 * Debounced local draft preservation for one form. Drafts are explicit
 * recovery snapshots: they restore only through the banner, clear only on
 * confirmed success or deliberate discard, and never publish.
 */
export function useDraft({
  scope,
  baseRevisionId,
  title,
  summary,
  value,
  initialTitle,
  initialSummary,
  initialValue,
  debounceMs = 800,
  storage,
}: {
  scope: DraftScope | null
  baseRevisionId: string | null
  title: string
  summary: string | null
  value: RichDocFieldValue
  initialTitle: string
  initialSummary: string | null
  initialValue: RichDocFieldValue
  debounceMs?: number
  storage?: DraftStorage | null
}) {
  const store = storage === undefined ? browserStorage() : storage
  const [stored, setStored] = useState<PlanWikiDraft | null>(() => {
    if (!scope || !store) return null
    const found = loadDraft(store, scope)
    if (!found) return null
    return draftEqualsInitial(
      found,
      initialTitle,
      initialSummary,
      toDraftValue(initialValue)
    )
      ? null
      : found
  })
  // The banner offers the stored draft only while it differs from the
  // live form: live typing never raises its own banner, but a
  // conflict-reload surfaces the retained draft for deliberate restore.
  const pendingDraft =
    stored && !draftEqualsInitial(stored, title, summary, toDraftValue(value))
      ? stored
      : null
  const [status, setStatus] = useState<DraftStatus>(
    scope && store ? 'clean' : 'disabled'
  )
  const [error, setError] = useState<string | null>(null)
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const latest = useRef({ title, summary, value, baseRevisionId })
  const baseline = useRef({
    title: initialTitle,
    summary: initialSummary,
    value: initialValue,
  })
  const lastWritten = useRef({
    title: initialTitle,
    summary: initialSummary,
    value: JSON.stringify(toDraftValue(initialValue)),
  })

  const writeNow = useCallback(() => {
    if (!scope || !store) return
    if (timer.current) {
      clearTimeout(timer.current)
      timer.current = null
    }
    const current = latest.current
    const draftValue = toDraftValue(current.value)
    const snapshot = {
      title: current.title,
      summary: current.summary,
      value: JSON.stringify(draftValue),
    }
    // An untouched form must not replace or delete a draft offered for recovery.
    if (JSON.stringify(snapshot) === JSON.stringify(lastWritten.current)) return
    if (
      current.title === baseline.current.title &&
      current.summary === baseline.current.summary &&
      JSON.stringify(draftValue) ===
        JSON.stringify(toDraftValue(baseline.current.value))
    ) {
      clearDraft(store, scope)
      lastWritten.current = snapshot
      setStored(null)
      setStatus('clean')
      setError(null)
      return
    }
    const written = {
      baseRevisionId: current.baseRevisionId,
      title: current.title,
      summary: current.summary,
      value: draftValue,
      savedAt: Date.now(),
    }
    const result = saveDraft(store, scope, written)
    if (result.ok) {
      lastWritten.current = snapshot
      setStored({ ...written, version: 1 as const })
      setStatus('saved')
      setError(null)
      setSavedAt(Date.now())
    } else {
      setStatus('error')
      setError(
        result.reason === 'quota'
          ? 'The draft could not be kept: browser storage is full.'
          : result.reason === 'too-large'
            ? 'The draft is too large to keep locally.'
            : 'The draft could not be kept: storage is unavailable.'
      )
    }
  }, [scope, store])

  useEffect(() => {
    latest.current = { title, summary, value, baseRevisionId }
    if (!scope || !store) return
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(writeNow, debounceMs)
    return () => {
      if (timer.current) {
        clearTimeout(timer.current)
        timer.current = null
      }
    }
  }, [
    scope,
    store,
    title,
    summary,
    value,
    baseRevisionId,
    debounceMs,
    writeNow,
  ])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const flush = () => writeNow()
    window.addEventListener('beforeunload', flush)
    return () => window.removeEventListener('beforeunload', flush)
  }, [writeNow])

  const restore = useCallback((): {
    title: string
    summary: string | null
    value: RichDocFieldValue
  } | null => {
    if (!stored) return null
    if (stored.value.contentFormat === 'markdown') {
      return {
        title: stored.title,
        summary: stored.summary,
        value: {
          contentFormat: 'markdown',
          body: stored.value.body,
        },
      }
    }
    const richdoc = parseStoredRichDoc(stored.value.content)
    if (!richdoc) return null
    return {
      title: stored.title,
      summary: stored.summary,
      value: { contentFormat: 'richdoc', content: richdoc },
    }
  }, [stored])

  const discard = useCallback(() => {
    if (scope && store) clearDraft(store, scope)
    setStored(null)
    setStatus('clean')
    setError(null)
  }, [scope, store])

  const clear = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current)
      timer.current = null
    }
    if (scope && store) clearDraft(store, scope)
    setStored(null)
    setStatus('clean')
    setError(null)
    setSavedAt(null)
    const current = latest.current
    lastWritten.current = {
      title: current.title,
      summary: current.summary,
      value: JSON.stringify(toDraftValue(current.value)),
    }
  }, [scope, store])

  const acceptRemote = useCallback(
    (remote: {
      title: string
      summary: string | null
      value: RichDocFieldValue
    }) => {
      if (timer.current) {
        clearTimeout(timer.current)
        timer.current = null
      }
      baseline.current = remote
      lastWritten.current = {
        title: remote.title,
        summary: remote.summary,
        value: JSON.stringify(toDraftValue(remote.value)),
      }
    },
    []
  )

  return {
    status,
    error,
    savedAt,
    pendingDraft,
    stale: pendingDraft ? isDraftStale(pendingDraft, baseRevisionId) : false,
    restore,
    discard,
    /** Replace the form baseline on remote reload without overwriting its recovery draft. */
    acceptRemote,
    /** Synchronous write of the current value; call on failed saves. */
    flush: writeNow,
    /** Clears storage; call only after confirmed success. */
    clear,
  }
}
