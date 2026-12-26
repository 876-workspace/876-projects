import type { CallToolResult } from '@modelcontextprotocol/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { mockGoal, mockIssue } from '../handlers.test-fixtures.js'
import { correctedCall, refusal } from './corrections.js'
import { ANSWER_LIMITS, answerSize } from './limits.js'
import { connectedGateway, textOf } from './test-support.js'

let close: (() => Promise<void>) | undefined
afterEach(async () => {
  await close?.()
  close = undefined
  vi.restoreAllMocks()
})

async function gateway(overrides: Parameters<typeof connectedGateway>[0] = {}) {
  const g = await connectedGateway(overrides)
  close = g.close
  const call = async (name: string, args: Record<string, unknown>) =>
    (await g.client.callTool({ name, arguments: args })) as CallToolResult
  return {
    ...g,
    read: (args: Record<string, unknown>) => call('projects_read', args),
    write: (args: Record<string, unknown>) => call('projects_write', args),
  }
}

type Failure = {
  error: {
    code: string
    message: string
    try?: { tool: string; arguments: Record<string, unknown> }
  }
}
const errorOf = (result: CallToolResult) =>
  (result.structuredContent as Failure).error

const expectShort = (result: CallToolResult, id = '') => {
  const size = answerSize(result)
  expect(size.text, `${id} text`).toBeLessThanOrEqual(ANSWER_LIMITS.error)
  expect(size.data, `${id} data`).toBeLessThanOrEqual(ANSWER_LIMITS.error)
}

const ok = <T>(data: T) => ({ data, error: null }) as never
const list = <T>(data: T[]) =>
  ok({
    object: 'list',
    data,
    has_more: false,
    total_count: data.length,
    url: '/',
  })

describe('reads with one meaning', () => {
  it.each([
    [
      'search with q',
      'issue',
      'search',
      { q: 'usage' },
      'issue list with search',
    ],
    [
      'list with query',
      'issue',
      'list',
      { query: 'usage' },
      'issue list with search',
    ],
    [
      'a plural resource',
      'issues',
      'find',
      { text: 'usage' },
      'issue list with search',
    ],
  ])('runs %s and says so', async (_, resource, action, filter, readAs) => {
    const g = await gateway()
    const spy = vi
      .spyOn(g.operator.issues, 'list')
      .mockResolvedValue(list([mockIssue]))
    const result = await g.read({ resource, action, filter })

    expect(spy).toHaveBeenCalledWith(
      'org_test_123',
      expect.objectContaining({ q: 'usage' })
    )
    expect(textOf(result).split('\n')[0]).toBe(
      `Read as ${readAs}. issue.list: 1 record(s)`
    )
  })

  it('searches the Goals of every readable project', async () => {
    const g = await gateway()
    const spy = vi
      .spyOn(g.operator.goals, 'listAll')
      .mockResolvedValue(list([mockGoal]))
    const result = await g.read({
      resource: 'goal',
      action: 'list',
      filter: { q: 'usage' },
    })

    expect(result.isError).toBeUndefined()
    expect(spy).toHaveBeenCalledWith('org_test_123', { q: 'usage', limit: 10 })
  })

  it.each([
    [{ limit: 80 }, 50],
    [{ limt: 30 }, 30],
  ])('keeps the limit of the filter %o', async (filter, limit) => {
    const g = await gateway()
    const spy = vi.spyOn(g.operator.issues, 'list').mockResolvedValue(list([]))
    await g.read({ resource: 'issue', action: 'list', filter })

    expect(spy).toHaveBeenCalledWith(
      'org_test_123',
      expect.objectContaining({ limit })
    )
  })

  it.each([
    [{ query: 'a', text: 'b' }, 'all mean `search`; send one'],
    [{ search: 'a', query: 'b' }, '`search` is already sent, send one'],
    [{ sta: 'open' }, 'use one of status, state, startingAfter'],
  ])('runs nothing when %o has no single meaning', async (filter, line) => {
    const g = await gateway()
    const spy = vi.spyOn(g.operator.issues, 'list')
    const result = await g.read({ resource: 'issue', action: 'list', filter })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain(line)
    expect(errorOf(result).try).toBeUndefined()
    expect(spy).not.toHaveBeenCalled()
  })

  it('refuses a limit sent twice', async () => {
    const g = await gateway()
    const spy = vi.spyOn(g.operator.issues, 'list')
    const result = await g.read({
      resource: 'issue',
      action: 'list',
      limit: 5,
      filter: { limit: 20 },
    })

    expect(textOf(result)).toContain('sent as limit 5 and in filter as 20')
    expect(spy).not.toHaveBeenCalled()
  })
})

describe('refused calls', () => {
  it('offers a read without the name that means nothing', async () => {
    const g = await gateway()
    const result = await g.read({
      resource: 'issue',
      action: 'search',
      filter: { q: 'usage', colour: 'red' },
    })

    const call = {
      resource: 'issue',
      action: 'list',
      filter: { search: 'usage' },
    }
    expect(errorOf(result).try).toEqual({
      tool: 'projects_read',
      arguments: call,
    })
    expect(textOf(result)).toContain(
      `Try: projects_read ${JSON.stringify(call)}`
    )
    expectShort(result)
  })

  it('offers a corrected write and writes nothing', async () => {
    const g = await gateway()
    const update = vi.spyOn(g.operator.issues, 'update')
    const result = await g.write({
      resource: 'issue',
      action: 'update',
      dryRun: true,
      items: [{ ref: 'PROJ-1', input: { statsu: 'done' } }],
    })

    // A corrected dry run stays a dry run.
    expect(textOf(result)).toContain(
      `Try: projects_write ${JSON.stringify({
        resource: 'issue',
        action: 'update',
        items: [{ ref: 'PROJ-1', input: { status: 'done' } }],
        dryRun: true,
      })}`
    )
    expect(update).not.toHaveBeenCalled()
    expectShort(result)
  })

  it('cuts a long value in the corrected write', async () => {
    const g = await gateway()
    const update = vi.spyOn(g.operator.issues, 'update')
    const result = await g.write({
      resource: 'issue',
      action: 'update',
      items: [
        {
          ref: 'PROJ-1',
          input: { statsu: 'done', description: 'd'.repeat(500) },
        },
      ],
    })

    expect(errorOf(result).try?.arguments).toMatchObject({
      items: [{ input: { status: 'done', description: `${'d'.repeat(79)}…` } }],
    })
    expect(update).not.toHaveBeenCalled()
    expectShort(result)
  })

  it('offers no write that drops a name', async () => {
    const g = await gateway()
    const result = await g.write({
      resource: 'issue',
      action: 'update',
      items: [{ ref: 'PROJ-1', input: { colour: 'red' } }],
    })

    expect(errorOf(result).try).toBeUndefined()
    expect(textOf(result)).toMatch(
      /Shape: projects_describe \{"resource":"issue","action":"update"\}$/
    )
    expectShort(result)
  })

  it('lets a renamed field supply the required one', async () => {
    const g = await gateway()
    const result = await g.write({
      resource: 'issue',
      action: 'create',
      items: [{ input: { titel: 'Page' } }],
    })

    expect(errorOf(result).try?.arguments).toMatchObject({
      items: [{ input: { title: 'Page' } }],
    })
    expect(textOf(result)).not.toContain('got missing')
  })

  it('names a required value that is missing', async () => {
    const g = await gateway()
    const result = await g.write({
      resource: 'issue',
      action: 'create',
      items: [{ input: { priority: 'high' } }],
    })

    expect(errorOf(result).try?.arguments).toMatchObject({
      items: [{ input: { priority: 'high', title: '<title>' } }],
    })
    expectShort(result)
  })

  it('says which type and work kind replace a type that does not exist', async () => {
    const g = await gateway()
    vi.spyOn(g.operator.issues, 'create').mockResolvedValue({
      data: null,
      error: {
        code: 'projects/work-item-type-not-found',
        message: 'The work item type could not be found.',
      },
    } as never)
    vi.spyOn(g.operator.workItemTypes, 'list').mockResolvedValue(
      list([
        { key: 'task', archivedAt: null },
        { key: 'bug', archivedAt: null },
        { key: 'old', archivedAt: 1 },
      ])
    )
    const result = await g.write({
      resource: 'issue',
      action: 'create',
      items: [{ input: { title: 'Page', type: 'research' } }],
    })

    expect(textOf(result)).toContain(
      'type "research" does not exist. Types: task, bug.'
    )
    expect(textOf(result)).toContain(
      'Use type "task" with workKind "investigation".'
    )
    expectShort(result)
  })

  it('lists the 12 closest resources for an unknown one', async () => {
    const g = await gateway()
    const result = await g.read({ resource: 'banana', action: 'list' })

    expect(textOf(result)).toMatch(
      /Resources you may use: ([a-z_]+, ){12}and \d+ more\./
    )
    expectShort(result)
  })

  it('gives a caller who may not use an operation no corrected call', async () => {
    const g = await gateway({
      principal: {
        role: 'worker',
        grant: { executionId: 'exec_own' },
        capabilities: ['execution.self.read'],
        expiresAt: 2_000_000_000,
      },
    })
    for (const result of [
      await g.read({
        resource: 'issue',
        action: 'list',
        filter: { query: 'a', colour: 'red' },
      }),
      await g.write({
        resource: 'issue',
        action: 'update',
        items: [{ ref: 'PROJ-1', input: { statsu: 'done' } }],
      }),
    ]) {
      expect(textOf(result)).toContain('You may not')
      expect(textOf(result)).not.toContain('Try:')
      expect(textOf(result)).not.toContain('allowed fields')
    }
  })

  it('answers an unknown name of every operation in 600 characters', async () => {
    const g = await gateway()
    const tools = {
      read: 'projects_read',
      write: 'projects_write',
      workflow: 'projects_workflow',
    } as const
    let answered = 0
    for (const op of g.registry.list()) {
      if (op.route === 'cli') continue
      // Some operations accept any name; they have nothing to refuse.
      const checked = await g.registry.validate(op.id, { zz_unknown: 'x' })
      if (checked.ok) continue
      const input = { zz_unknown: 'x'.repeat(200) }
      const args =
        op.route === 'read'
          ? { resource: op.resource, action: op.action, filter: input }
          : op.route === 'write'
            ? {
                resource: op.resource,
                action: op.action,
                items: [{ input }],
                confirm: true,
              }
            : op.route === 'workflow'
              ? { name: op.id, input, confirm: true }
              : undefined
      const result = args
        ? ((await g.client.callTool({
            name: tools[op.route as keyof typeof tools],
            arguments: args,
          })) as CallToolResult)
        : checked.result
      expect(result.isError, op.id).toBe(true)
      expectShort(result, op.id)
      answered += 1
    }
    expect(answered).toBeGreaterThan(250)
    expect(g.fetchMock).not.toHaveBeenCalled()
  }, 60_000)
})

describe('correctedCall', () => {
  const args = { resource: 'x', items: [{ input: { nme: 'a' } }] }
  const unknown = (near: string[]) =>
    [{ kind: 'unknown', at: ['items', 0, 'input'], name: 'nme', near }] as const

  it('renames in a write only a name with one near match', () => {
    expect(correctedCall('projects_write', args, unknown(['name']))).toEqual({
      tool: 'projects_write',
      arguments: { resource: 'x', items: [{ input: { name: 'a' } }] },
    })
    expect(correctedCall('projects_write', args, unknown([]))).toBeUndefined()
    expect(
      correctedCall('projects_write', args, unknown(['name', 'note']))
    ).toBeUndefined()
    expect(args.items[0]!.input).toEqual({ nme: 'a' })
  })

  it('never repeats a secret', () => {
    const result = refusal('validation/invalid-arguments', {
      lines: () => ['wrong'],
      shape: {},
      call: {
        tool: 'projects_write',
        arguments: {
          password: 'hunter2',
          clientSecret: 'shh',
          apiKey: 'k'.repeat(21),
          key: 'short-key',
        },
      },
    })

    expect(errorOf(result).try?.arguments).toEqual({
      password: '<value>',
      clientSecret: '<value>',
      apiKey: '<value>',
      key: 'short-key',
    })
  })
})
