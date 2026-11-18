import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { setCurrentSession } from '../agent-session-tools.js'
import { callOperation } from '../test-support/operations.js'
import { connectedGateway, extra, textOf } from './test-support.js'
import { handleSession, resetReportedSessionRole } from './session.js'
import { depsOf } from './test-support.js'

let close: (() => Promise<void>) | undefined
beforeEach(() => {
  setCurrentSession(undefined)
  resetReportedSessionRole()
})
afterEach(async () => {
  vi.restoreAllMocks()
  await close?.()
  close = undefined
})

const sessionData = {
  id: 'ses_1',
  title: 'Gateway work',
  stage: 'implementing',
  state: 'live',
  outcome: 'completed',
  runId: null,
  identity: { role: 'agent' },
}

async function gateway() {
  const g = await connectedGateway()
  close = g.close
  return g
}

describe('projects_session', () => {
  it('maps start fields onto session.start with tasks as the plan', async () => {
    const g = await gateway()
    const op = g.registry.get('session.start')!
    const handler = vi.spyOn(op, 'handler').mockResolvedValue({
      content: [{ type: 'text', text: 'session: ses_1' }],
      structuredContent: { sessionId: 'ses_1' },
    })
    const result = await g.client.callTool({
      name: 'projects_session',
      arguments: {
        action: 'start',
        title: 'Gateway work',
        role: 'orchestrator',
        issue: 'PROJ-1',
        stage: 'planning',
        tasks: [
          { title: 'one', status: 'pending' },
          { title: 'two', status: 'pending' },
        ],
      },
    })
    expect(handler.mock.calls[0]![0]).toEqual({
      title: 'Gateway work',
      role: 'orchestrator',
      issue: 'PROJ-1',
      stage: 'planning',
      plan: ['one', 'two'],
    })
    expect(textOf(result).split('\n')[0]).toBe('session.start: Gateway work')
  })

  it('maps update and end fields', async () => {
    const g = await gateway()
    const update = vi
      .spyOn(g.registry.get('session.update')!, 'handler')
      .mockResolvedValue({
        content: [{ type: 'text', text: 'ok' }],
      })
    const end = vi
      .spyOn(g.registry.get('session.end')!, 'handler')
      .mockResolvedValue({
        content: [{ type: 'text', text: 'ok' }],
        structuredContent: { sessionId: 'ses_1' },
      })
    const tasks = [{ title: 'one', status: 'in_progress' as const }]
    await g.client.callTool({
      name: 'projects_session',
      arguments: {
        action: 'update',
        stage: 'verifying',
        note: 'halfway',
        tasks,
      },
    })
    expect(update.mock.calls[0]![0]).toEqual({
      stage: 'verifying',
      note: 'halfway',
      tasks,
    })
    const result = await g.client.callTool({
      name: 'projects_session',
      arguments: {
        action: 'end',
        outcome: 'completed',
        summary: 'Done',
        changedPaths: ['a.ts'],
        acknowledgements: [
          { childId: 'ses_2', reason: 'cancelled on purpose' },
        ],
      },
    })
    expect(end.mock.calls[0]![0]).toEqual({
      outcome: 'completed',
      summary: 'Done',
      changedPaths: ['a.ts'],
      acknowledgements: [{ childId: 'ses_2', reason: 'cancelled on purpose' }],
    })
    expect(textOf(result).split('\n')[0]).toBe('session.end: ses_1')
  })

  it('rejects a field sent with the wrong action and does not call the operation', async () => {
    const g = await gateway()
    const handlers = ['session.start', 'session.update', 'session.end'].map(
      (id) => vi.spyOn(g.registry.get(id)!, 'handler')
    )
    for (const args of [
      { action: 'start', title: 't', note: 'n' },
      { action: 'update', issue: 'PROJ-1' },
      { action: 'end', outcome: 'completed', summary: 's', stage: 'planning' },
    ] as const) {
      const result = await handleSession(depsOf(g), args as never, extra)
      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain('Not used by this action; remove:')
    }
    for (const handler of handlers) expect(handler).not.toHaveBeenCalled()
  })

  it('returns what the session.end operation returns', async () => {
    const g = await gateway()
    setCurrentSession('ses_1')
    const end = vi
      .spyOn(g.operator.agentSessions, 'end')
      .mockResolvedValue({ data: sessionData, error: null } as never)
    vi.spyOn(g.operator.delivery.runs, 'context').mockResolvedValue({
      data: {},
      error: null,
    } as never)
    const args = {
      outcome: 'completed',
      summary: 'Done',
      changedPaths: ['a.ts'],
    }
    const direct = await callOperation(g.registry, 'session.end', args)
    setCurrentSession('ses_1')
    const viaGateway = await g.client.callTool({
      name: 'projects_session',
      arguments: { action: 'end', ...args },
    })
    expect(end).toHaveBeenCalledTimes(2)
    const body = (result: { content?: unknown }) =>
      (result.content as { text: string }[])[0]!.text
        .split('\n')
        .slice(2)
        .join('\n')
    expect(viaGateway.isError).toBe(direct.isError)
    expect(body(viaGateway)).toBe(textOf(direct))
    expect(viaGateway.structuredContent).toEqual(direct.structuredContent)
  })

  it('passes tasks with workerExecutionIds cleanly through session.update and surfaces API 4xx param and description errors', async () => {
    const g = await gateway()
    setCurrentSession('ses_1')
    const update = vi.spyOn(g.operator.agentSessions, 'update')
    update.mockResolvedValueOnce({
      data: sessionData,
      error: null,
    } as never)

    const tasks = [
      {
        title: 'Assign workers',
        status: 'in_progress' as const,
        workerExecutionIds: ['agex_1', 'agex_2'],
      },
      {
        title: 'Clear workers',
        status: 'pending' as const,
        workerExecutionIds: [],
      },
    ]
    const okResult = await g.client.callTool({
      name: 'projects_session',
      arguments: {
        action: 'update',
        tasks,
      },
    })
    expect(okResult.isError).not.toBe(true)
    expect(update).toHaveBeenCalledWith(
      g.config.organizationId,
      'ses_1',
      expect.objectContaining({ tasks })
    )

    update.mockResolvedValueOnce({
      data: null,
      error: {
        code: 'validation/invalid-arguments',
        message:
          'Invalid tasks: workerExecutionIds must reference child executions',
        param: 'tasks.0.workerExecutionIds',
        description: 'Unknown worker execution agex_missing.',
        details: {
          issues: [
            {
              path: 'tasks.0.workerExecutionIds',
              message: 'Unknown worker execution agex_missing.',
            },
          ],
        },
      },
    } as never)
    const errResult = await g.client.callTool({
      name: 'projects_session',
      arguments: {
        action: 'update',
        tasks: [
          {
            title: 'Assign workers',
            status: 'in_progress',
            workerExecutionIds: ['agex_missing'],
          },
        ],
      },
    })
    expect(errResult.isError).toBe(true)
    expect(textOf(errResult)).toContain(
      'Invalid tasks: workerExecutionIds must reference child executions'
    )
    expect(textOf(errResult)).toContain('Field: tasks.0.workerExecutionIds')
    expect(textOf(errResult)).toContain(
      'Unknown worker execution agex_missing.'
    )
    expect(errResult.structuredContent).toMatchObject({
      error: {
        code: 'validation/invalid-arguments',
        param: 'tasks.0.workerExecutionIds',
        description: 'Unknown worker execution agex_missing.',
      },
    })
  })
})
