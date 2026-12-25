import {
  createIssueDisplayState,
  createIssueFilter,
  decodeIssueFilterParam,
} from '@876/projects/contracts'
import { describe, expect, it } from 'vitest'
import {
  resolveWorkspaceSavedFilter,
  savedWorkspaceDisplay,
  workspaceIssueViewSnapshot,
  writeWorkspaceFilter,
} from './workspace-saved-view'

const condition = (value: string) =>
  ({ kind: 'condition', field: 'status', operator: 'is', value }) as const

describe('workspace saved views', () => {
  it('uses saved conditions only when the URL does not contain a draft', () => {
    const saved = createIssueFilter([condition('todo')])
    const edited = createIssueFilter([condition('done')])
    expect(resolveWorkspaceSavedFilter(saved, undefined, false)).toEqual({ ok: true, filter: saved })
    expect(resolveWorkspaceSavedFilter(saved, edited, true)).toEqual({ ok: true, filter: edited })
  })

  it('supports an explicit empty draft and rejects malformed input', () => {
    const saved = createIssueFilter([condition('done')])
    const empty = createIssueFilter([])
    expect(resolveWorkspaceSavedFilter(saved, empty, true)).toEqual({ ok: true, filter: empty })
    expect(resolveWorkspaceSavedFilter(saved, undefined, true)).toEqual({ ok: false })
    expect(resolveWorkspaceSavedFilter({}, undefined, false)).toEqual({ ok: false })
  })

  it('clears conditions without losing the selected view, its display or search', () => {
    const query = writeWorkspaceFilter(
      new URLSearchParams('q=test&order=updated&cursor=old&before=old'),
      null,
      'view_1',
    )
    expect(query.get('view')).toBe('view_1')
    expect(query.get('q')).toBe('test')
    expect(query.get('order')).toBe('updated')
    expect(query.has('cursor')).toBe(false)
    expect(query.has('before')).toBe(false)
    expect(decodeIssueFilterParam(query.get('f')!)).toEqual(createIssueFilter([]))
  })

  it('maps just the supported saved display controls', () => {
    expect(savedWorkspaceDisplay({
      layout: 'list',
      groupBy: 'priority',
      orderBy: 'manual',
      properties: ['status', 'status', 'obsolete'],
    })).toEqual({ group: 'priority', order: 'manual', properties: ['status'] })
  })

  it('captures the effective filter, flat filter controls, statuses and display', () => {
    expect(
      workspaceIssueViewSnapshot({
        statusIds: ['todo', 'started'],
        display: createIssueDisplayState({
          group: 'priority',
          order: 'manual',
          properties: ['identifier', 'status'],
        }),
        query: {
          project: 'prj_1',
          assignee: 'usr_1',
          label: 'label_1',
          priority: 'high',
        },
      })
    ).toEqual({
      filters: createIssueFilter([
        { kind: 'condition', field: 'project', operator: 'is', value: 'prj_1' },
        { kind: 'condition', field: 'assignee', operator: 'is', value: 'usr_1' },
        {
          kind: 'condition',
          field: 'status',
          operator: 'isAnyOf',
          value: ['todo', 'started'],
        },
        { kind: 'condition', field: 'priority', operator: 'is', value: 'high' },
        { kind: 'condition', field: 'label', operator: 'is', value: 'label_1' },
      ]),
      display: {
        layout: 'list',
        groupBy: 'priority',
        orderBy: 'manual',
        properties: ['identifier', 'status'],
      },
    })
  })

  it('returns null for controls that cannot be represented in a saved issue filter', () => {
    const display = createIssueDisplayState({ group: 'none' })
    expect(
      workspaceIssueViewSnapshot({ malformed: true, display })
    ).toBeNull()
    expect(
      workspaceIssueViewSnapshot({ display, query: { q: 'search' } })
    ).toBeNull()
    expect(
      workspaceIssueViewSnapshot({
        display,
        query: { github: 'linked' },
      })
    ).toBeNull()
    expect(
      workspaceIssueViewSnapshot({
        display,
        query: { includeArchived: true },
      })
    ).toBeNull()
    expect(workspaceIssueViewSnapshot({ display, statusIds: [] })).toBeNull()
  })
})
