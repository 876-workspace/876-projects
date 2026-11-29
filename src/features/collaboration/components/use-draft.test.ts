import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  draftKey,
  loadDraft,
  type DraftScope,
  type DraftStorage,
} from '../drafts.js'
import { useDraft } from './use-draft.js'

function memoryStorage(): DraftStorage & { keys(): string[] } {
  const store = new Map<string, string>()
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value)
    },
    removeItem: (key: string) => {
      store.delete(key)
    },
    keys: () => [...store.keys()],
  }
}

const scope: DraftScope = {
  tenantId: 'org_1',
  userId: 'usr_1',
  projectId: 'prj_1',
  planId: 'plan_1',
  kind: 'plan',
}

const initial = { contentFormat: 'markdown' as const, body: 'Hello' }

function hookProps(storage: DraftStorage): Parameters<typeof useDraft>[0] {
  return {
    scope,
    baseRevisionId: 'rev_1',
    title: 'Kickoff',
    summary: null,
    value: initial,
    initialTitle: 'Kickoff',
    initialSummary: null,
    initialValue: initial,
    debounceMs: 800,
    storage,
  }
}

function setup(
  storage: DraftStorage,
  overrides?: Partial<Parameters<typeof useDraft>[0]>
) {
  return renderHook(
    (props: Parameters<typeof useDraft>[0]) => useDraft(props),
    {
      initialProps: { ...hookProps(storage), ...overrides },
    }
  )
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('useDraft', () => {
  it('preserves a draft when restored content becomes the editor initial value', () => {
    const storage = memoryStorage()
    const hook = setup(storage)
    const edited = {
      contentFormat: 'markdown' as const,
      body: 'Recovered body',
    }
    act(() =>
      hook.rerender({
        ...hookProps(storage),
        value: edited,
        initialValue: edited,
      })
    )
    act(() => {
      vi.advanceTimersByTime(800)
    })
    expect(loadDraft(storage, scope)?.value).toEqual(edited)
  })

  it('keeps the authored draft after a remote reload and a successful clear', () => {
    const storage = memoryStorage()
    const hook = setup(storage)
    const edited = { contentFormat: 'markdown' as const, body: 'Local changes' }
    act(() => hook.rerender({ ...hookProps(storage), value: edited }))
    act(() => {
      vi.advanceTimersByTime(800)
    })
    const remote = {
      contentFormat: 'markdown' as const,
      body: 'Remote changes',
    }
    act(() =>
      hook.result.current.acceptRemote({
        title: 'Remote title',
        summary: null,
        value: remote,
      })
    )
    act(() =>
      hook.rerender({
        ...hookProps(storage),
        title: 'Remote title',
        value: remote,
        initialValue: remote,
        baseRevisionId: 'rev_2',
      })
    )
    act(() => {
      vi.advanceTimersByTime(5000)
    })
    expect(loadDraft(storage, scope)?.value).toEqual(edited)
    act(() => hook.result.current.clear())
    act(() =>
      hook.rerender({
        ...hookProps(storage),
        title: 'Remote title',
        value: remote,
        initialValue: remote,
        baseRevisionId: 'rev_3',
      })
    )
    act(() => {
      vi.advanceTimersByTime(5000)
    })
    expect(loadDraft(storage, scope)).toBeNull()
  })

  it('keeps an untouched recovery draft after autosave and beforeunload', () => {
    const storage = memoryStorage()
    const saved = JSON.stringify({
      version: 1,
      baseRevisionId: 'rev_0',
      title: 'Recovered',
      summary: null,
      value: { contentFormat: 'markdown', body: 'Unsaved work' },
      savedAt: 1700000000000,
    })
    storage.setItem(draftKey(scope), saved)
    const { result } = setup(storage)
    act(() => {
      vi.advanceTimersByTime(5000)
    })
    expect(storage.getItem(draftKey(scope))).toBe(saved)
    expect(result.current.pendingDraft?.title).toBe('Recovered')
    act(() => {
      window.dispatchEvent(new Event('beforeunload'))
    })
    expect(storage.getItem(draftKey(scope))).toBe(saved)
  })

  it('saves edits after the debounce window', () => {
    const storage = memoryStorage()
    const { result, rerender } = setup(storage)
    act(() => {
      rerender({
        scope,
        baseRevisionId: 'rev_1',
        title: 'Kickoff',
        summary: null,
        value: { contentFormat: 'markdown', body: 'Hello edited' },
        initialTitle: 'Kickoff',
        initialSummary: null,
        initialValue: initial,
        debounceMs: 800,
        storage,
      })
    })
    expect(result.current.status).toBe('clean')
    expect(loadDraft(storage, scope)).toBeNull()
    act(() => {
      vi.advanceTimersByTime(800)
    })
    expect(result.current.status).toBe('saved')
    expect(loadDraft(storage, scope)?.value).toEqual({
      contentFormat: 'markdown',
      body: 'Hello edited',
    })
  })

  it('never writes while the form matches its initial state', () => {
    const storage = memoryStorage()
    const { result } = setup(storage)
    act(() => {
      vi.advanceTimersByTime(5000)
    })
    expect(storage.keys()).toHaveLength(0)
    expect(result.current.status).toBe('clean')
  })

  it('clears the stored draft when edits return to initial', () => {
    const storage = memoryStorage()
    const edited = { contentFormat: 'markdown' as const, body: 'Changed' }
    const { result, rerender } = setup(storage, { value: edited })
    act(() => {
      vi.advanceTimersByTime(800)
    })
    expect(loadDraft(storage, scope)).not.toBeNull()
    act(() => {
      rerender({
        scope,
        baseRevisionId: 'rev_1',
        title: 'Kickoff',
        summary: null,
        value: initial,
        initialTitle: 'Kickoff',
        initialSummary: null,
        initialValue: initial,
        debounceMs: 800,
        storage,
      })
    })
    act(() => {
      vi.advanceTimersByTime(800)
    })
    expect(loadDraft(storage, scope)).toBeNull()
    expect(result.current.status).toBe('clean')
  })

  it('offers a stored draft for deliberate restore', () => {
    const storage = memoryStorage()
    storage.setItem(
      draftKey(scope),
      JSON.stringify({
        version: 1,
        baseRevisionId: 'rev_1',
        title: 'Draft title',
        summary: null,
        value: { contentFormat: 'markdown', body: 'Draft body' },
        savedAt: 1700000000000,
      })
    )
    const { result } = setup(storage)
    expect(result.current.pendingDraft?.title).toBe('Draft title')
    expect(result.current.stale).toBe(false)
    expect(result.current.restore()).toEqual({
      title: 'Draft title',
      summary: null,
      value: { contentFormat: 'markdown', body: 'Draft body' },
    })
  })

  it('flags drafts based on an older revision without applying them', () => {
    const storage = memoryStorage()
    storage.setItem(
      draftKey(scope),
      JSON.stringify({
        version: 1,
        baseRevisionId: 'rev_0',
        title: 'Draft title',
        summary: null,
        value: { contentFormat: 'markdown', body: 'Draft body' },
        savedAt: 1700000000000,
      })
    )
    const { result } = setup(storage)
    expect(result.current.pendingDraft).not.toBeNull()
    expect(result.current.stale).toBe(true)
  })

  it('hides drafts that match the initial state', () => {
    const storage = memoryStorage()
    storage.setItem(
      draftKey(scope),
      JSON.stringify({
        version: 1,
        baseRevisionId: 'rev_1',
        title: 'Kickoff',
        summary: null,
        value: initial,
        savedAt: 1700000000000,
      })
    )
    const { result } = setup(storage)
    expect(result.current.pendingDraft).toBeNull()
  })

  it('discards deliberately and clears storage', () => {
    const storage = memoryStorage()
    storage.setItem(
      draftKey(scope),
      JSON.stringify({
        version: 1,
        baseRevisionId: 'rev_1',
        title: 'Draft title',
        summary: null,
        value: { contentFormat: 'markdown', body: 'Draft body' },
        savedAt: 1700000000000,
      })
    )
    const { result } = setup(storage)
    act(() => {
      result.current.discard()
    })
    expect(result.current.pendingDraft).toBeNull()
    expect(loadDraft(storage, scope)).toBeNull()
  })

  it('flushes synchronously and clears only on demand', () => {
    const storage = memoryStorage()
    const { result, rerender } = setup(storage)
    act(() => {
      rerender({
        scope,
        baseRevisionId: 'rev_1',
        title: 'Kickoff v2',
        summary: null,
        value: initial,
        initialTitle: 'Kickoff',
        initialSummary: null,
        initialValue: initial,
        debounceMs: 800,
        storage,
      })
    })
    act(() => {
      result.current.flush()
    })
    expect(loadDraft(storage, scope)?.title).toBe('Kickoff v2')
    act(() => {
      vi.advanceTimersByTime(5000)
    })
    // Flush cancels the pending timer; the draft is written exactly once.
    expect(loadDraft(storage, scope)?.title).toBe('Kickoff v2')
    act(() => {
      result.current.clear()
    })
    expect(loadDraft(storage, scope)).toBeNull()
  })

  it('reports quota failures without throwing', () => {
    const storage = memoryStorage()
    const quota: DraftStorage = {
      ...storage,
      setItem: () => {
        throw new DOMException('full', 'QuotaExceededError')
      },
    }
    const { result, rerender } = setup(quota)
    act(() => {
      rerender({
        scope,
        baseRevisionId: 'rev_1',
        title: 'Kickoff v2',
        summary: null,
        value: initial,
        initialTitle: 'Kickoff',
        initialSummary: null,
        initialValue: initial,
        debounceMs: 800,
        storage: quota,
      })
    })
    act(() => {
      vi.advanceTimersByTime(800)
    })
    expect(result.current.status).toBe('error')
    expect(result.current.error).toMatch(/storage is full/)
  })

  it('stays disabled without a scope', () => {
    const storage = memoryStorage()
    const { result, rerender } = setup(storage, { scope: null })
    act(() => {
      rerender({
        scope: null,
        baseRevisionId: 'rev_1',
        title: 'Kickoff v2',
        summary: null,
        value: initial,
        initialTitle: 'Kickoff',
        initialSummary: null,
        initialValue: initial,
        debounceMs: 800,
        storage,
      })
    })
    act(() => {
      vi.advanceTimersByTime(5000)
    })
    expect(result.current.status).toBe('disabled')
    expect(storage.keys()).toHaveLength(0)
  })
})
