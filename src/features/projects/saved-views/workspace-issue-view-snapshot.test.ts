import {
  createIssueFilter,
  DEFAULT_ISSUE_DISPLAY,
} from '@876/projects/contracts'
import { expect, it } from 'vitest'
import { workspaceIssueViewSnapshot } from './workspace-saved-view'

it('keeps an OR group intact and serializes workspace status and contextual filters', () => {
  const filter = createIssueFilter(
    [
      { kind: 'condition', field: 'priority', operator: 'is', value: 'high' },
      { kind: 'condition', field: 'priority', operator: 'is', value: 'urgent' },
    ],
    'or'
  )
  const result = workspaceIssueViewSnapshot({
    filter,
    statusIds: ['wfs_todo', 'wfs_started'],
    project: 'prj_1',
    assignee: 'me',
    creator: 'user_1',
    display: { ...DEFAULT_ISSUE_DISPLAY, group: 'assignee' },
  })
  expect(result?.display.groupBy).toBe('assignee')
  expect(result?.filters.root.children).toEqual(
    expect.arrayContaining([
      filter.root,
      expect.objectContaining({ field: 'project', value: 'prj_1' }),
      expect.objectContaining({ field: 'assignee', value: 'me' }),
      expect.objectContaining({ field: 'creator', value: 'user_1' }),
      expect.objectContaining({
        field: 'status',
        value: ['wfs_todo', 'wfs_started'],
      }),
    ])
  )
})

it.each([
  { q: 'private term' },
  { statusIds: [] },
  { malformed: true },
  { includeArchived: true },
  { github: 'closed' },
  { github: 'linked' },
])('does not silently widen an unsaveable view: %o', (input) =>
  expect(
    workspaceIssueViewSnapshot({ display: DEFAULT_ISSUE_DISPLAY, ...input })
  ).toBeNull()
)
