import { afterEach, describe, expect, it } from 'vitest'

import {
  LIST_RESTORE_TTL_MS,
  clearListRestore,
  listRestoreKey,
  readListRestore,
  saveListRestore,
  syncListRestoreOwner,
} from './use-list-restore'

const entry = (scrollY: number) => ({
  rows: [{ id: String(scrollY) }],
  hasMore: true,
  scrollY,
})

describe('list restore', () => {
  afterEach(clearListRestore)

  it('keys a list by pathname and search', () => {
    expect(listRestoreKey('/users', '')).toBe('/users')
    expect(listRestoreKey('/users', 'q=ann')).toBe('/users?q=ann')
  })

  it('returns what was saved within ten minutes, then forgets it', () => {
    saveListRestore('/users', entry(420), 0)
    expect(readListRestore('/users', LIST_RESTORE_TTL_MS)).toEqual(entry(420))
    expect(readListRestore('/users', LIST_RESTORE_TTL_MS + 1)).toBeNull()
    expect(readListRestore('/users', 0)).toBeNull()
  })

  it('keeps at most five lists, newest winning', () => {
    for (let index = 0; index < 6; index += 1)
      saveListRestore(`/list-${index}`, entry(index), 0)
    expect(readListRestore('/list-0', 0)).toBeNull()
    expect(readListRestore('/list-5', 0)).toEqual(entry(5))
    saveListRestore('/list-1', entry(11), 0)
    saveListRestore('/list-6', entry(6), 0)
    expect(readListRestore('/list-1', 0)).toEqual(entry(11))
    expect(readListRestore('/list-2', 0)).toBeNull()
  })

  it('forgets everything when the signed-in user changes', () => {
    syncListRestoreOwner('user_a')
    saveListRestore('/users', entry(1), 0)
    syncListRestoreOwner('user_a')
    expect(readListRestore('/users', 0)).not.toBeNull()
    syncListRestoreOwner('user_b')
    expect(readListRestore('/users', 0)).toBeNull()
  })
})
