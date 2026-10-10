import { beforeEach, describe, expect, it } from 'vitest'

import {
  clearDraft,
  DRAFT_MAX_BYTES,
  draftEqualsInitial,
  draftKey,
  isDraftStale,
  loadDraft,
  saveDraft,
  type DraftScope,
  type DraftStorage,
  type PlanWikiDraft,
} from './drafts'

function memoryStorage(initial?: Record<string, string>): DraftStorage {
  const store = new Map<string, string>(Object.entries(initial ?? {}))
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value)
    },
    removeItem: (key: string) => {
      store.delete(key)
    },
  }
}

const scope: DraftScope = {
  tenantId: 'org_1',
  userId: 'usr_1',
  projectId: 'prj_1',
  pageId: 'wiki_1',
  kind: 'wiki',
}

function draft(overrides?: Partial<PlanWikiDraft>): PlanWikiDraft {
  return {
    version: 1,
    baseRevisionId: 'rev_1',
    title: 'Kickoff',
    summary: null,
    value: { contentFormat: 'markdown', body: 'Hello' },
    savedAt: 1700000000000,
    ...overrides,
  }
}

describe('draftKey', () => {
  it('separates tenants, users, projects, pages, and kinds', () => {
    const keys = new Set([
      draftKey(scope),
      draftKey({ ...scope, tenantId: 'org_2' }),
      draftKey({ ...scope, userId: 'usr_2' }),
      draftKey({ ...scope, projectId: 'prj_2' }),
      draftKey({ ...scope, kind: 'plan' }),
      draftKey({ ...scope, pageId: null }),
      draftKey({ ...scope, pageId: 'wiki_2' }),
    ])
    expect(keys.size).toBe(7)
  })

  it('escapes separator collisions', () => {
    expect(draftKey({ ...scope, projectId: 'a.b' })).not.toBe(
      draftKey({ ...scope, projectId: 'a', kind: 'plan' })
    )
  })
})

describe('draft round-trip', () => {
  let storage: DraftStorage
  beforeEach(() => {
    storage = memoryStorage()
  })

  it('saves and loads a draft', () => {
    expect(saveDraft(storage, scope, draft())).toEqual({ ok: true })
    expect(loadDraft(storage, scope)).toEqual(draft())
  })

  it('reads corrupt or foreign payloads as absent', () => {
    const broken = memoryStorage({
      [draftKey(scope)]: '{nope',
    })
    expect(loadDraft(broken, scope)).toBeNull()
    const foreign = memoryStorage({
      [draftKey(scope)]: JSON.stringify({ version: 99 }),
    })
    expect(loadDraft(foreign, scope)).toBeNull()
  })

  it('clears drafts', () => {
    saveDraft(storage, scope, draft())
    clearDraft(storage, scope)
    expect(loadDraft(storage, scope)).toBeNull()
  })

  it('refuses oversized drafts before touching storage', () => {
    const huge = draft({
      value: { contentFormat: 'markdown', body: 'x'.repeat(DRAFT_MAX_BYTES) },
    })
    expect(saveDraft(storage, scope, huge)).toEqual({
      ok: false,
      reason: 'too-large',
    })
    expect(loadDraft(storage, scope)).toBeNull()
  })

  it('reports quota failures instead of throwing', () => {
    const quota: DraftStorage = {
      ...storage,
      setItem: () => {
        throw new DOMException('full', 'QuotaExceededError')
      },
    }
    expect(saveDraft(quota, scope, draft())).toEqual({
      ok: false,
      reason: 'quota',
    })
  })

  it('survives missing storage', () => {
    expect(saveDraft(null, scope, draft())).toEqual({
      ok: false,
      reason: 'unavailable',
    })
    expect(loadDraft(undefined, scope)).toBeNull()
    expect(() => clearDraft(null, scope)).not.toThrow()
  })
})

describe('draft staleness', () => {
  it('flags drafts based on an older revision', () => {
    expect(isDraftStale(draft(), 'rev_2')).toBe(true)
    expect(isDraftStale(draft(), 'rev_1')).toBe(false)
  })

  it('never calls new-document drafts stale', () => {
    expect(isDraftStale(draft({ baseRevisionId: null }), 'rev_9')).toBe(false)
    expect(isDraftStale(draft(), null)).toBe(false)
  })
})

describe('draftEqualsInitial', () => {
  it('compares title, summary, and value payloads', () => {
    const current = draft()
    expect(
      draftEqualsInitial(current, 'Kickoff', null, {
        contentFormat: 'markdown',
        body: 'Hello',
      })
    ).toBe(true)
    expect(draftEqualsInitial(current, 'Other', null, current.value)).toBe(
      false
    )
    expect(draftEqualsInitial(current, 'Kickoff', 'S', current.value)).toBe(
      false
    )
    expect(
      draftEqualsInitial(current, 'Kickoff', null, {
        contentFormat: 'markdown',
        body: 'Changed',
      })
    ).toBe(false)
  })
})
