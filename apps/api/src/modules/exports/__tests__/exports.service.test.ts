import { beforeEach, describe, expect, it, vi } from 'vitest'

const { issues, time } = vi.hoisted(() => ({
  issues: { list: vi.fn() },
  time: { listTimeEntries: vi.fn() },
}))

vi.mock('../../issues/index.js', () => issues)
vi.mock('../../time/index.js', () => time)

const service = await import('../exports.service.js')

function issueItem(overrides = {}) {
  return {
    id: 'iss_1',
    identifier: 'CONSOLE-1',
    title: 'Ship it',
    status: 'todo',
    typeKey: 'task',
    priority: 'high',
    assigneeUserId: null,
    dueDate: null,
    projectKey: 'CONSOLE',
    createdAt: 1700000000,
    updatedAt: 1700000000,
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('buildWorkItemsCsv', () => {

  it('guards formula injection', async () => {
    issues.list.mockResolvedValueOnce({
      data: {
        items: [issueItem({ title: '=HYPERLINK("http://evil")' })],
        hasMore: false,
        totalCount: 1,
      },
      error: null,
    })
    const result = await service.buildWorkItemsCsv('org_1', {})
    const csv = (result as { csv: string }).csv
    expect(csv).toContain("'=HYPERLINK")
  })

  it('follows pagination cursors', async () => {
    issues.list
      .mockResolvedValueOnce({
        data: {
          items: [issueItem({ id: 'iss_1' })],
          hasMore: true,
          totalCount: 2,
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          items: [issueItem({ id: 'iss_2', identifier: 'CONSOLE-2' })],
          hasMore: false,
          totalCount: 2,
        },
        error: null,
      })
    const result = await service.buildWorkItemsCsv('org_1', {})
    expect('csv' in result && result.count).toBe(2)
    expect(issues.list).toHaveBeenLastCalledWith(
      'org_1',
      expect.objectContaining({ starting_after: 'iss_1' })
    )
  })
})
