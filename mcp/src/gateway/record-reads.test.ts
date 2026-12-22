import { afterEach, describe, expect, it, vi } from 'vitest'

import type { Issue } from '@876/projects/contracts'

import { mockGoal, mockIssue } from '../handlers.test-fixtures.js'
import { connectedGateway, textOf } from './test-support.js'

let close: (() => Promise<void>) | undefined
afterEach(async () => {
  vi.restoreAllMocks()
  await close?.()
  close = undefined
})

type Gateway = Awaited<ReturnType<typeof connectedGateway>>

const members: Issue[] = Array.from({ length: 42 }, (_, i) => ({
  ...mockIssue,
  id: `iss_${String(i + 1).padStart(2, '0')}`,
  number: i + 1,
  identifier: `CONSOLE-${i + 1}`,
  title: `Member ${i + 1}`,
  description: 'A long description. '.repeat(100),
  assigneeUserId: i === 1 ? null : 'usr_assignee',
}))

/** A Goal whose members can only be listed by its database id, as the API does. */
function stubGoal(g: Gateway) {
  const retrieve = vi
    .spyOn(g.operator.goals, 'retrieve')
    .mockResolvedValue({ data: mockGoal, error: null })
  const list = vi
    .spyOn(g.operator.issues, 'list')
    .mockImplementation(async (_org, query) => {
      const matching = query?.goalId === mockGoal.id ? members : []
      const after = matching.findIndex(
        (issue) => issue.id === query?.startingAfter
      )
      const start = query?.startingAfter === undefined ? 0 : after + 1
      const limit = query?.limit ?? 25
      return {
        data: {
          object: 'list' as const,
          data: matching.slice(start, start + limit),
          has_more: start + limit < matching.length,
          total_count: matching.length,
          url: '/issues',
        },
        error: null,
      }
    })
  vi.spyOn(g.operator.recordAttachments, 'list').mockResolvedValue({
    data: {
      attachments: [],
      commentAttachments: [],
      truncated: false,
      truncationReason: null,
      nextCursor: null,
      unavailableCount: 0,
    },
    error: null,
  })
  return { retrieve, list }
}

type GoalData = {
  memberIssues: Record<string, unknown>[]
  memberIssueTotalCount: number
  hasMore: boolean
  nextStartingAfter: string | null
}

const readGoal = (g: Gateway, args: Record<string, unknown>) =>
  g.client.callTool({
    name: 'projects_read',
    arguments: { resource: 'goal', ...args },
  })

describe('goal get', () => {
  it.each(['summary', 'detail'])(
    'returns 25 short member rows and a cursor in %s view, by key and by id',
    async (view) => {
      const g = await connectedGateway()
      close = g.close
      stubGoal(g)

      const byKey = await readGoal(g, { refs: [mockGoal.key], view })
      const byId = await readGoal(g, { refs: [mockGoal.id], view })

      const data = byKey.structuredContent as unknown as GoalData
      expect(data.memberIssues).toHaveLength(25)
      expect(data.memberIssues[0]).toEqual({
        key: 'CONSOLE-1',
        title: 'Member 1',
        status: 'in-progress',
        priority: 'high',
        assignee: 'usr_assignee',
      })
      expect(data.memberIssues[1]).toMatchObject({ assignee: null })
      expect(data.memberIssueTotalCount).toBe(42)
      expect(data.hasMore).toBe(true)
      expect(data.nextStartingAfter).toBe('iss_25')
      expect(textOf(byKey)).toContain('iss_25')
      expect(JSON.stringify(byKey)).not.toContain('A long description')
      expect(byId.structuredContent).toEqual(byKey.structuredContent)
    }
  )

  it.each(['summary', 'detail'])(
    'continues from the cursor in %s view',
    async (view) => {
      const g = await connectedGateway()
      close = g.close
      stubGoal(g)

      const result = await readGoal(g, {
        refs: [mockGoal.key],
        cursor: 'iss_25',
        view,
      })

      const data = result.structuredContent as unknown as GoalData
      expect(data.memberIssues).toHaveLength(17)
      expect(data.memberIssues[0]).toMatchObject({ key: 'CONSOLE-26' })
      expect(data.hasMore).toBe(false)
      expect(data.nextStartingAfter).toBeNull()
    }
  )
})

function stubIssueList(g: Gateway) {
  return vi.spyOn(g.operator.issues, 'list').mockResolvedValue({
    data: {
      object: 'list',
      data: [mockIssue],
      has_more: false,
      total_count: 1,
      url: '/issues',
    },
    error: null,
  })
}

describe('search', () => {
  it.each([{ q: 'workspace' }, { query: 'workspace' }])(
    'runs the Issue list with the text in %o',
    async (filter) => {
      const g = await connectedGateway()
      close = g.close
      const list = stubIssueList(g)

      const result = await g.client.callTool({
        name: 'projects_read',
        arguments: { resource: 'issue', action: 'search', filter },
      })

      expect(result.isError).not.toBe(true)
      expect(textOf(result)).toContain('CONSOLE-12')
      expect(list.mock.calls[0]![1]).toMatchObject({ q: 'workspace' })
    }
  )

  it('asks for the text when an Issue search has none', async () => {
    const g = await connectedGateway()
    close = g.close
    const list = stubIssueList(g)

    const result = await g.client.callTool({
      name: 'projects_read',
      arguments: { resource: 'issue', action: 'search' },
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain('filter q')
    expect(list).not.toHaveBeenCalled()
  })

  it('names the action and filter to use on a resource with a text filter', async () => {
    const g = await connectedGateway()
    close = g.close

    const result = await g.client.callTool({
      name: 'projects_read',
      arguments: { resource: 'goal', action: 'search' },
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain('"goal" has no action "search"')
    expect(textOf(result)).toContain('action "list" with filter q')
  })

  it('names the filters of a resource whose list has no text filter', async () => {
    const g = await connectedGateway()
    close = g.close

    const result = await g.client.callTool({
      name: 'projects_read',
      arguments: { resource: 'run', action: 'search' },
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain('action "list"')
    expect(textOf(result)).toContain('no text filter')
    expect(textOf(result)).toContain('(filters: ref')
  })
})
