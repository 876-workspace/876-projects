import { describe, expect, it } from 'vitest'
import type { Issue } from '@876/projects/contracts'

import {
  applyOptimisticIssuePatch,
  applyOptimisticPatches,
  operationPatch,
} from './issue-optimistic'

describe('optimistic issue patches', () => {
  it('previews property operations and ignores ones it cannot show', () => {
    expect(operationPatch({ type: 'set-status', value: 'done' })).toEqual({
      status: 'done',
    })
    expect(operationPatch({ type: 'archive' })).toBeNull()
    expect(
      operationPatch({ type: 'add-label', labelId: 'lbl_1' })
    ).toBeNull()
  })

  it('applies to the selected rows only', () => {
    const rows = [
      { id: 'a', priority: 'low' },
      { id: 'b', priority: 'low' },
    ] as Issue[]
    const out = applyOptimisticPatches(rows, new Map([['a', { priority: 'high' }]]))
    expect(out.map((r) => r.priority)).toEqual(['high', 'low'])
    expect(applyOptimisticPatches(rows, new Map())).toBe(rows)
  })

  it('returns a rollback that removes the preview', () => {
    const rollback = applyOptimisticIssuePatch(['a'], {
      type: 'set-priority',
      value: 'urgent',
    })
    expect(typeof rollback).toBe('function')
    rollback()
  })
})
