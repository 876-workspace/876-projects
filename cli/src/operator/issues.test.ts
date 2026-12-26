import { describe, expect, it, vi } from 'vitest'
import type { DelegationApi } from '../daemon/delegations.js'
import type { HostEnvironment } from '../env.js'
import { commandOperator } from './index.js'

const issue = {
  id: 'iss_1',
  identifier: 'TEAM-17',
  title: 'Read issue by key',
  status: 'todo',
  description: 'The full issue description',
  revision: 7,
}
const ok = <T>(data: T) => ({ data, error: null })

function harness() {
  const issues = {
    list: vi.fn().mockResolvedValue(ok({ data: [issue], has_more: true })),
    retrieve: vi.fn().mockResolvedValue(ok(issue)),
    create: vi.fn().mockResolvedValue(ok(issue)),
    update: vi.fn().mockResolvedValue(ok(issue)),
    archive: vi.fn().mockResolvedValue(ok(issue)),
    restore: vi.fn().mockResolvedValue(ok(issue)),
    delete: vi.fn().mockResolvedValue(ok({ deleted: true })),
  }
  const lines: string[] = []
  const api = {
    organizationId: 'org_1',
    userId: 'usr_1',
    projects: { issues },
  } as unknown as DelegationApi
  const run = (...args: string[]) =>
    commandOperator(
      { homeDir: '/nonexistent' } as HostEnvironment,
      { log: (line) => lines.push(line) },
      'issues',
      args,
      api
    )
  return { issues, lines, run }
}

describe('Issue operator commands', () => {
  it('passes scoped filters and prints a forward cursor', async () => {
    const { issues, lines, run } = harness()
    expect(
      await run(
        'list',
        '--project',
        'APP',
        '--team',
        'tm_1',
        '--q',
        'read',
        '--status',
        'todo',
        '--priority',
        'high',
        '--assignee',
        'usr_1',
        '--limit',
        '11',
        '--after',
        'iss_0',
        '--include-archived'
      )
    ).toBe(0)
    expect(issues.list).toHaveBeenCalledWith('org_1', {
      project: 'APP',
      q: 'read',
      limit: 11,
      startingAfter: 'iss_0',
      includeArchived: true,
      view: 'system:all',
      filter: {
        logic: 'and',
        conditions: [
          { field: 'status', operator: 'has-any', value: ['todo'] },
          { field: 'priority', operator: 'is-any-of', value: ['high'] },
          { field: 'assignee', operator: 'has-any', value: ['usr_1'] },
          { field: 'team', operator: 'has-any', value: ['tm_1'] },
        ],
      },
    })
    expect(lines).toContain(
      'More results: use --after iss_1 with the same filters.'
    )
  })

  it('turns list flags into conditions on a named view, read as the signed-in person', async () => {
    const { issues, run } = harness()
    expect(
      await run(
        'list',
        '--view',
        'Triage',
        '--type',
        'bug, task',
        '--assignee',
        'me',
        '--claimed',
        'false',
        '--completed-since=-P7D'
      )
    ).toBe(0)
    expect(issues.list.mock.calls[0]![1]).toMatchObject({
      view: 'Triage',
      keepViewFilter: true,
      claimed: false,
      actorUserId: 'usr_1',
      filter: {
        conditions: [
          { field: 'type', value: ['bug', 'task'] },
          { field: 'assignee', value: 'current-user' },
          { field: 'completedAt', operator: 'after' },
        ],
      },
    })
  })

  it.each([
    ['--state', 'doing'],
    ['--blocked', 'yes'],
  ])('fails before querying for an unknown %s value', async (flag, value) => {
    const { issues, run } = harness()
    expect(await run('list', flag, value)).toBe(2)
    expect(issues.list).not.toHaveBeenCalled()
  })

  it.each(['0', '101', '1e2'])(
    'fails before querying for invalid limit %s',
    async (value) => {
      const { issues, run } = harness()
      expect(await run('list', '--limit', value)).toBe(2)
      expect(issues.list).not.toHaveBeenCalled()
    }
  )

  it('creates with the signed-in actor and preserves the project reference', async () => {
    const { issues, run } = harness()
    expect(
      await run(
        'create',
        '--title',
        '  Read issue by key  ',
        '--project',
        'APP',
        '--status',
        'todo',
        '--description',
        'markdown',
        '--type',
        'bug'
      )
    ).toBe(0)
    expect(issues.create).toHaveBeenCalledWith('org_1', {
      title: issue.title,
      projectId: 'APP',
      status: 'todo',
      description: 'markdown',
      typeKey: 'bug',
      creatorUserId: 'usr_1',
    })
    expect(await run('create', '--title', '  ')).toBe(2)
    expect(issues.create).toHaveBeenCalledTimes(1)
  })

  it('uses the canonical record and the observed revision for an update', async () => {
    const { issues, run } = harness()
    expect(
      await run(
        'update',
        'TEAM-17',
        '--description',
        'null',
        '--status',
        'in-progress'
      )
    ).toBe(0)
    expect(issues.retrieve).toHaveBeenCalledWith('org_1', 'TEAM-17')
    expect(issues.update).toHaveBeenCalledWith('org_1', 'iss_1', {
      expectedRevision: 7,
      actorUserId: 'usr_1',
      description: null,
      status: 'in-progress',
    })
  })

  it('uses an explicit revision without a read and refuses empty updates', async () => {
    const { issues, run } = harness()
    expect(
      await run('update', 'iss_1', '--title', 'New', '--expected-revision', '0')
    ).toBe(0)
    expect(issues.retrieve).not.toHaveBeenCalled()
    expect(issues.update).toHaveBeenCalledWith('org_1', 'iss_1', {
      expectedRevision: 0,
      actorUserId: 'usr_1',
      title: 'New',
    })
    expect(await run('update', 'iss_1', '--expected-revision', '0')).toBe(2)
    expect(issues.update).toHaveBeenCalledTimes(1)
  })

  it('never treats reversible archive or restore as hard-delete', async () => {
    const { issues, run } = harness()
    for (const action of ['archive', 'restore'] as const) {
      expect(await run(action, 'TEAM-17')).toBe(0)
      expect(issues[action]).toHaveBeenCalledWith('org_1', 'TEAM-17', {
        actor: { type: 'user', id: 'usr_1' },
      })
    }
    expect(issues.delete).not.toHaveBeenCalled()
  })

  it('previews the resolved record and only deletes it on explicit confirmation', async () => {
    const { issues, lines, run } = harness()
    expect(await run('delete', 'TEAM-17')).toBe(2)
    expect(lines.join('\n')).toContain(
      'TEAM-17 Read issue by key [todo] (ID: iss_1)'
    )
    expect(issues.delete).not.toHaveBeenCalled()
    expect(await run('delete', 'TEAM-17', '--yes')).toBe(0)
    expect(issues.delete).toHaveBeenCalledExactlyOnceWith('org_1', 'iss_1')
  })

  it('returns the SDK error without guessing a record ID', async () => {
    const { issues, lines, run } = harness()
    issues.retrieve.mockResolvedValueOnce({
      data: null,
      error: { message: 'Not found' },
    })
    expect(await run('delete', 'TEAM-17', '--yes')).toBe(1)
    expect(lines.join('\n')).toContain('Not found')
    expect(issues.delete).not.toHaveBeenCalled()
  })
})
