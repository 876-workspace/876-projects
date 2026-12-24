import { describe, expect, it, vi } from 'vitest'
import { commandOperator } from './index.js'
import type { HostEnvironment } from '../env.js'
import type { OperatorContext } from './shared.js'

const goal = {
  id: 'ms_1',
  key: 'M1',
  name: 'Review',
  status: 'open',
  summary: null,
}
function fixture() {
  const ok = (data: unknown) => ({ data, error: null })
  const goals = {
    create: vi.fn().mockResolvedValue(ok(goal)),
    list: vi.fn().mockResolvedValue(ok({ data: [goal] })),
    listAll: vi.fn().mockResolvedValue(ok({ data: [goal] })),
    retrieve: vi.fn().mockResolvedValue(ok(goal)),
    update: vi.fn().mockResolvedValue(ok({ ...goal, status: 'completed' })),
    delete: vi
      .fn()
      .mockResolvedValue(
        ok({ id: goal.id, deleted: true, clearedIssueCount: 1 })
      ),
  }
  const list = vi.fn().mockResolvedValue(
    ok({
      data: [{ id: 'prj_1', key: 'PROJ' }],
      has_more: false,
    })
  )
  const api = {
    organizationId: 'org_1',
    userId: 'usr_1',
    projects: { goals, projects: { list } },
  } as unknown as OperatorContext['api']
  const out = { log: vi.fn() }
  const run = (...args: string[]) =>
    commandOperator(
      { homeDir: '/tmp' } as HostEnvironment,
      out,
      'goals',
      args,
      api
    )
  return { goals, list, out, run }
}

describe('eight76 goals', () => {
  it('creates, resolves a key only in the supplied Project, and updates with actor attribution', async () => {
    const { run, goals } = fixture()
    expect(
      await run(
        'create',
        '--project',
        'PROJ',
        '--key',
        'M1',
        '--name',
        'Review'
      )
    ).toBe(0)
    expect(goals.create).toHaveBeenCalledWith('org_1', {
      projectId: 'prj_1',
      key: 'M1',
      name: 'Review',
      actorUserId: 'usr_1',
    })
    expect(await run('show', 'M1', '--project', 'PROJ')).toBe(0)
    expect(goals.retrieve).toHaveBeenCalledWith('org_1', 'ms_1')
    expect(
      await run('update', 'ms_1', '--status', 'completed', '--summary', 'null')
    ).toBe(0)
    expect(goals.update).toHaveBeenLastCalledWith('org_1', 'ms_1', {
      status: 'completed',
      summary: null,
      actorUserId: 'usr_1',
    })
    expect(await run('update', 'ms_1')).toBe(2)
  })

  it('requires express delete confirmation and does not clear linked Issues implicitly', async () => {
    const { run, out, goals } = fixture()
    expect(await run('delete', 'M1', '--project', 'PROJ')).toBe(2)
    expect(out.log.mock.calls.flat().join('\n')).toContain(
      'Nothing was changed'
    )
    expect(goals.delete).not.toHaveBeenCalled()
    expect(await run('delete', 'ms_1', '--yes')).toBe(0)
    expect(goals.delete).toHaveBeenLastCalledWith('org_1', 'ms_1', {
      actorUserId: 'usr_1',
    })
    expect(await run('delete', 'ms_1', '--yes', '--clear-issues')).toBe(0)
    expect(goals.delete).toHaveBeenLastCalledWith('org_1', 'ms_1', {
      clearIssues: true,
      actorUserId: 'usr_1',
    })
  })
})
