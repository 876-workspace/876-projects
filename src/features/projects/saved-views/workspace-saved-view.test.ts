import { createIssueFilter, ISSUE_FILTER_MAX_CONDITIONS } from '@876/projects/contracts'
import { describe, expect, it } from 'vitest'
import { resolveWorkspaceSavedFilter, savedWorkspaceDisplay } from './workspace-saved-view'

const condition = (value: string) =>
  ({ kind: 'condition', field: 'status', operator: 'is', value }) as const

describe('workspace saved views', () => {
  it('keeps the saved OR group under AND with the temporary filter', () => {
    const saved = {
      v: 1,
      root: { kind: 'group', op: 'or', children: [condition('done'), condition('todo')] },
    }
    const overlay = createIssueFilter([condition('done')])
    expect(resolveWorkspaceSavedFilter(saved, overlay, true)).toEqual({
      ok: true,
      filter: createIssueFilter([saved.root as typeof overlay.root, condition('done')]),
    })
  })

  it('rejects malformed and oversized compositions instead of widening', () => {
    const saved = createIssueFilter(
      Array.from({ length: ISSUE_FILTER_MAX_CONDITIONS }, () => condition('done'))
    )
    expect(resolveWorkspaceSavedFilter(saved, undefined, true)).toEqual({ ok: false })
    expect(resolveWorkspaceSavedFilter({}, undefined, false)).toEqual({ ok: false })
    expect(resolveWorkspaceSavedFilter(saved, createIssueFilter([condition('todo')]), true))
      .toEqual({ ok: false })
  })

  it('maps just the supported saved display controls', () => {
    expect(savedWorkspaceDisplay({
      layout: 'list',
      groupBy: 'priority',
      orderBy: 'manual',
      properties: ['status', 'status', 'obsolete'],
    })).toEqual({ group: 'priority', order: 'manual', properties: ['status'] })
  })
})
