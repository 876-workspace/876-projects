import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  mockComment,
  mockIssue,
  mockWorkItemType,
} from '../handlers.test-fixtures.js'
import { createIdempotencyStore } from './idempotency.js'
import { handleWrite } from './write.js'
import { connectedGateway, depsOf, extra, textOf } from './test-support.js'

let close: (() => Promise<void>) | undefined
afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  await close?.()
  close = undefined
})

async function gateway(overrides: Parameters<typeof connectedGateway>[0] = {}) {
  const g = await connectedGateway(overrides)
  close = g.close
  vi.spyOn(g.operator.issues, 'retrieve').mockResolvedValue({
    data: mockIssue,
    error: null,
  })
  return g
}

const write = (
  g: Awaited<ReturnType<typeof gateway>>,
  args: Record<string, unknown>
) => g.client.callTool({ name: 'projects_write', arguments: args })

describe('projects_write', () => {
  it('writes one item and returns the operation result under the operation line', async () => {
    const g = await gateway()
    const update = vi
      .spyOn(g.operator.issues, 'update')
      .mockResolvedValue({ data: mockIssue, error: null })
    const result = await write(g, {
      resource: 'issue',
      action: 'update',
      items: [{ ref: 'PROJ-1', input: { priority: 'high' } }],
    })
    expect(result.isError).not.toBe(true)
    expect(update).toHaveBeenCalledWith('org_test_123', 'PROJ-1', {
      priority: 'high',
    })
    const first = textOf(result).split('\n')[0]!
    expect(first).toMatch(/^issue\.update: \S+ updated$/)
  })

  it('answers a status change in one line and returns the full record only with view detail', async () => {
    const g = await gateway()
    vi.spyOn(g.operator.issues, 'update').mockResolvedValue({
      data: { ...mockIssue, status: 'in-progress' },
      error: null,
    })
    const args = {
      resource: 'issue',
      action: 'update',
      items: [{ ref: 'PROJ-1', input: { status: 'in-progress' } }],
    }
    const short = await write(g, args)
    const detail = await write(g, { ...args, view: 'detail' })
    const size = (result: unknown) => JSON.stringify(result).length
    expect(textOf(short).split('\n').slice(0, 3)).toEqual([
      'issue.update: CONSOLE-12 updated',
      '',
      `${mockIssue.identifier} \u2014 ${mockIssue.title}: status in-progress`,
    ])
    expect(short.structuredContent).toEqual({
      id: mockIssue.id,
      key: mockIssue.identifier,
      changed: { status: 'in-progress' },
    })
    // About 4 characters a token: well under 100 tokens instead of the record.
    expect(size(short)).toBeLessThan(400)
    expect(size(detail)).toBeGreaterThan(size(short) * 3)
  })

  it('saves the valid items of a batch of three and lists the refused one by its index', async () => {
    const g = await gateway()
    const update = vi
      .spyOn(g.operator.issues, 'update')
      .mockResolvedValue({ data: mockIssue, error: null })
    const result = await write(g, {
      resource: 'issue',
      action: 'update',
      items: [
        { ref: 'PROJ-1', input: { priority: 'high' } },
        { ref: 'PROJ-2', input: { priority: 'urgent-ish' } },
        { ref: 'PROJ-3', input: { priority: 'low' } },
      ],
    })
    expect(update.mock.calls.map((call) => call[1])).toEqual(['PROJ-1', 'PROJ-3'])
    const lines = textOf(result).split('\n')
    expect(lines[0]).toBe('issue.update: 2 of 3 succeeded')
    expect(lines.find((line) => line.startsWith('1 PROJ-2: failed:'))).toContain(
      'priority'
    )
  })

  it('writes several items in order and reports each on its own', async () => {
    const g = await gateway()
    const update = vi
      .spyOn(g.operator.issues, 'update')
      .mockResolvedValueOnce({ data: mockIssue, error: null })
      .mockResolvedValueOnce({
        data: null,
        error: { code: 'projects/not-found', message: 'No such issue' },
      })
      .mockResolvedValueOnce({ data: mockIssue, error: null })
    const result = await write(g, {
      resource: 'issue',
      action: 'update',
      items: [
        { ref: 'PROJ-1', input: { priority: 'high' } },
        { ref: 'PROJ-2', input: { priority: 'low' } },
        { ref: 'PROJ-3', input: { priority: 'none' } },
      ],
    })
    expect(update.mock.calls.map((call) => call[1])).toEqual([
      'PROJ-1',
      'PROJ-2',
      'PROJ-3',
    ])
    const lines = textOf(result).split('\n')
    expect(lines[0]).toBe('issue.update: 2 of 3 succeeded')
    expect(lines).toContain('2 of 3 succeeded.')
    expect(lines.some((l) => l.startsWith('0 PROJ-1: ok'))).toBe(true)
    expect(lines.some((l) => l.startsWith('1 PROJ-2: failed:'))).toBe(true)
    expect(lines.some((l) => l.startsWith('2 PROJ-3: ok'))).toBe(true)
    expect(
      (result.structuredContent as { results: { ok: boolean }[] }).results.map(
        (r) => r.ok
      )
    ).toEqual([true, false, true])
  })

  it('names the finished items and the one that may have been saved when the limit cuts a batch short', async () => {
    vi.stubEnv('PROJECTS_MCP_TOOL_TIMEOUT_MS', '1000')
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const g = await gateway()
    vi.spyOn(g.operator.issues, 'update')
      .mockResolvedValueOnce({ data: mockIssue, error: null })
      .mockReturnValueOnce(new Promise(() => undefined))
    const result = await write(g, {
      resource: 'issue',
      action: 'update',
      items: [
        { ref: 'PROJ-1', input: { priority: 'high' } },
        { ref: 'PROJ-2', input: { priority: 'low' } },
        { ref: 'PROJ-3', input: { priority: 'none' } },
      ],
    })
    expect(result.isError).toBe(true)
    const text = textOf(result)
    expect(text).toMatch(/^0 PROJ-1: ok \S+$/m)
    expect(text).toContain('1 PROJ-2: may have been saved')
    expect(text).toContain('Item 2 was not started.')
  })

  it('lets one item fail authorization without blocking the others', async () => {
    const g = await gateway({
      defaultUserId: 'usr_worker',
      principal: {
        role: 'worker',
        grant: {
          executionId: 'exec_own',
          projectId: 'prj_own',
          runId: 'run_own',
          issueIds: ['iss_123'],
        },
        capabilities: null,
        expiresAt: 2_000_000_000,
      },
    })
    vi.spyOn(g.operator.delivery.executions, 'retrieve').mockResolvedValue({
      data: { status: 'running' },
      error: null,
    } as never)
    const update = vi
      .spyOn(g.operator.issues, 'update')
      .mockResolvedValue({ data: mockIssue, error: null })
    const result = await write(g, {
      resource: 'issue',
      action: 'update',
      items: [
        { ref: 'CONSOLE-12', input: { status: 'in_review' } },
        { ref: 'CONSOLE-12', input: { status: 'done' } },
        { ref: 'CONSOLE-12', input: { status: 'in_review' } },
      ],
    })
    expect(update).toHaveBeenCalledTimes(2)
    const lines = textOf(result).split('\n')
    expect(lines[0]).toBe('issue.update: 2 of 3 succeeded')
    expect(lines.find((l) => l.startsWith('1 '))).toContain(
      'You may not update issue for CONSOLE-12'
    )
    expect(lines.find((l) => l.startsWith('1 '))).toContain(
      'To ask for access, create an access_request.'
    )
  })

  it('requires confirm for irreversible actions and writes nothing without it', async () => {
    const g = await gateway()
    const op = g.registry.get('acceptance_criteria.delete')!
    const handler = vi.spyOn(op, 'handler').mockResolvedValue({
      content: [{ type: 'text', text: 'deleted' }],
    })
    const refused = await write(g, {
      resource: 'acceptance_criteria',
      action: 'delete',
      items: [{ ref: 'ac_1', input: {} }],
    })
    expect(refused.isError).toBe(true)
    expect(textOf(refused)).toContain(
      'acceptance_criteria.delete cannot be undone. Repeat the call with confirm: true if that is intended.'
    )
    expect(handler).not.toHaveBeenCalled()
    const confirmed = await write(g, {
      resource: 'acceptance_criteria',
      action: 'delete',
      confirm: true,
      items: [{ ref: 'ac_1', input: {} }],
    })
    expect(confirmed.isError).not.toBe(true)
    expect(handler).toHaveBeenCalledWith(
      { criterion: 'ac_1' },
      expect.anything()
    )
    expect(textOf(confirmed).split('\n')[0]).toBe(
      'acceptance_criteria.delete: ac_1 deleted'.replace('ac_1', 'ac_1')
    )
  })

  it('requires confirm: true for goal.delete and deletes the goal when confirmed', async () => {
    const g = await gateway()
    const del = vi.spyOn(g.operator.goals, 'delete').mockResolvedValue({
      data: {
        object: 'projects.goal',
        id: 'ms_1',
        deleted: true,
        clearedIssueCount: 0,
      },
      error: null,
    })
    const refused = await write(g, {
      resource: 'goal',
      action: 'delete',
      items: [{ ref: 'ms_1', input: {} }],
    })
    expect(refused.isError).toBe(true)
    expect(textOf(refused)).toContain(
      'goal.delete cannot be undone. Repeat the call with confirm: true if that is intended.'
    )
    expect(del).not.toHaveBeenCalled()

    const confirmed = await write(g, {
      resource: 'goal',
      action: 'delete',
      confirm: true,
      items: [{ ref: 'ms_1', input: { clearIssues: true } }],
    })
    expect(confirmed.isError).not.toBe(true)
    expect(del).toHaveBeenCalledWith('org_test_123', 'ms_1', {
      clearIssues: true,
    })
    expect(textOf(confirmed).split('\n')[0]).toBe('goal.delete: ms_1 deleted')
  })

  it('validates a dry run and calls no handler', async () => {
    const g = await gateway()
    const op = g.registry.get('issue.update')!
    const handler = vi.spyOn(op, 'handler')
    const result = await write(g, {
      resource: 'issue',
      action: 'update',
      dryRun: true,
      items: [{ ref: 'PROJ-1', input: { priority: 'high' } }],
    })
    expect(handler).not.toHaveBeenCalled()
    const text = textOf(result)
    expect(text.split('\n')[0]).toBe('issue.update: 1 of 1 succeeded (dry run)')
    expect(text).toContain('Dry run: nothing was written.')
    expect(text).toContain('"priority":"high"')
    const invalid = await write(g, {
      resource: 'issue',
      action: 'update',
      dryRun: true,
      items: [{ ref: 'PROJ-1', input: { priority: 'sideways' } }],
    })
    expect(invalid.isError).toBe(true)
    expect(handler).not.toHaveBeenCalled()
  })

  it('sets a native dryRun flag and calls the handler', async () => {
    const g = await gateway()
    const op = g.registry.get('issue_plan.update')!
    const handler = vi.spyOn(op, 'handler').mockResolvedValue({
      content: [{ type: 'text', text: 'would update plan' }],
    })
    await write(g, {
      resource: 'issue_plan',
      action: 'update',
      dryRun: true,
      items: [{ ref: 'PROJ-1', input: { bodyMarkdown: 'text' } }],
    })
    expect(handler).toHaveBeenCalledTimes(1)
    expect(handler.mock.calls[0]![0]).toMatchObject({
      issue: 'PROJ-1',
      dryRun: true,
    })
  })

  it('returns the earlier result for a repeated idempotencyKey', async () => {
    const g = await gateway()
    const update = vi
      .spyOn(g.operator.issues, 'update')
      .mockResolvedValue({ data: mockIssue, error: null })
    const args = {
      resource: 'issue',
      action: 'update',
      idempotencyKey: 'key-1',
      items: [{ ref: 'PROJ-1', input: { priority: 'high' } }],
    }
    const first = await write(g, args)
    const repeat = await write(g, args)
    expect(update).toHaveBeenCalledTimes(1)
    expect(textOf(repeat).split('\n')[0]).toBe(textOf(first).split('\n')[0])
    expect(textOf(repeat)).toContain(
      'Already applied with this idempotencyKey; returning the earlier result.'
    )
    // Other items under the same key are a different call.
    await write(g, {
      ...args,
      items: [{ ref: 'PROJ-2', input: { priority: 'high' } }],
    })
    expect(update).toHaveBeenCalledTimes(2)
  })

  it('retries a write after the API returns 500 under the same idempotencyKey', async () => {
    const g = await gateway()
    let updateCalls = 0
    g.fetchMock.mockImplementation(async (_input, init) => {
      if (init?.method !== 'PATCH') {
        return Response.json({ data: mockIssue, error: null })
      }
      updateCalls += 1
      if (updateCalls === 1) {
        return Response.json(
          {
            data: null,
            error: {
              code: 'projects/internal-error',
              message: 'Something went wrong. Please try again.',
            },
          },
          { status: 500 }
        )
      }
      return Response.json({ data: mockIssue, error: null })
    })
    const args = {
      resource: 'issue',
      action: 'update',
      idempotencyKey: 'retry-500',
      items: [{ ref: 'PROJ-1', input: { priority: 'high' } }],
    }

    const first = await write(g, args)
    expect(first.isError).toBe(true)
    expect(
      (first.structuredContent as { error: { code: string } }).error.code
    ).toBe('projects/api-unavailable')

    const retry = await write(g, args)
    expect(retry.isError).not.toBe(true)
    expect(updateCalls).toBe(2)
    expect(textOf(retry)).toContain('issue.update:')
    expect(textOf(retry)).not.toContain('Already applied')
  })

  it('replays a successful write when retried with the same idempotencyKey', async () => {
    const g = await gateway()
    const update = vi
      .spyOn(g.operator.issues, 'update')
      .mockResolvedValue({ data: mockIssue, error: null })
    const args = {
      resource: 'issue',
      action: 'update',
      idempotencyKey: 'retry-success',
      items: [{ ref: 'PROJ-1', input: { priority: 'high' } }],
    }

    const first = await write(g, args)
    const retry = await write(g, args)
    expect(update).toHaveBeenCalledTimes(1)
    expect(retry.isError).not.toBe(true)
    expect(textOf(retry)).toContain(
      'Already applied with this idempotencyKey; returning the earlier result.'
    )
    expect(textOf(retry).split('\n')[0]).toBe(textOf(first).split('\n')[0])
  })

  it('replays a validation failure when retried with the same idempotencyKey', async () => {
    const g = await gateway()
    const update = vi.spyOn(g.operator.issues, 'update')
    const args = {
      resource: 'issue',
      action: 'update',
      idempotencyKey: 'retry-validation',
      items: [{ ref: 'PROJ-1', input: { priority: 'sideways' } }],
    }

    const first = await write(g, args)
    const retry = await write(g, args)
    expect(update).not.toHaveBeenCalled()
    expect(first.isError).toBe(true)
    expect(textOf(retry)).toContain(
      'Already applied with this idempotencyKey; returning the earlier result.'
    )
    expect(textOf(retry).split('\n')[0]).toBe(textOf(first).split('\n')[0])
  })

  it('warns that a same-key retry re-sends a mixed batch that had a retryable failure', async () => {
    const g = await gateway()
    const update = vi
      .spyOn(g.operator.issues, 'update')
      .mockResolvedValueOnce({ data: mockIssue, error: null })
      .mockResolvedValueOnce({
        data: null,
        error: { code: 'projects/api-unavailable', message: 'API is down' },
      })
    const result = await write(g, {
      resource: 'issue',
      action: 'update',
      idempotencyKey: 'mixed-retryable',
      items: [
        { ref: 'PROJ-1', input: { priority: 'high' } },
        { ref: 'PROJ-2', input: { priority: 'low' } },
      ],
    })
    expect(update).toHaveBeenCalledTimes(2)
    expect(textOf(result)).toContain(
      'Retrying with the same idempotencyKey re-sends the whole batch; retry only the failed items.'
    )
  })

  it('does not replay an MCP tool timeout under the same idempotencyKey', async () => {
    const g = await gateway()
    vi.spyOn(g.operator.issues, 'update')
      .mockResolvedValueOnce({
        data: null,
        error: { code: 'mcp/tool-timeout', message: 'timed out' },
      })
      .mockResolvedValueOnce({ data: mockIssue, error: null })
    const args = {
      resource: 'issue',
      action: 'update',
      idempotencyKey: 'retry-timeout',
      items: [{ ref: 'PROJ-1', input: { priority: 'high' } }],
    }

    const first = await write(g, args)
    const retry = await write(g, args)
    expect(first.isError).toBe(true)
    expect(retry.isError).not.toBe(true)
    expect(textOf(retry)).not.toContain('Already applied')
  })

  it('refuses more than 25 items', async () => {
    const g = await gateway()
    const result = await handleWrite(
      depsOf(g),
      {
        resource: 'issue_comment',
        action: 'create',
        items: Array.from({ length: 26 }, () => ({ input: { body: 'x' } })),
      },
      extra,
      createIdempotencyStore()
    )
    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain('Send at most 25 items per call.')
    // The protocol layer refuses it before the handler too.
    const viaProtocol = await write(g, {
      resource: 'issue_comment',
      action: 'create',
      items: Array.from({ length: 26 }, () => ({ input: { body: 'x' } })),
    })
    expect(viaProtocol.isError).toBe(true)
  })

  it('maps expectedRevision where the operation has one and fails the item where not', async () => {
    const g = await gateway()
    const op = g.registry.get('issue.update')!
    const handler = vi.spyOn(op, 'handler').mockResolvedValue({
      content: [{ type: 'text', text: 'ok' }],
    })
    await write(g, {
      resource: 'issue',
      action: 'update',
      items: [
        { ref: 'PROJ-1', input: { priority: 'high' }, expectedRevision: 4 },
      ],
    })
    expect(handler.mock.calls[0]![0]).toMatchObject({ expectedRevision: 4 })
    vi.spyOn(g.operator.comments, 'create').mockResolvedValue({
      data: mockComment,
      error: null,
    })
    const unsupported = await write(g, {
      resource: 'issue_comment',
      action: 'create',
      items: [{ input: { issue: 'PROJ-1', body: 'hi' }, expectedRevision: 2 }],
    })
    expect(unsupported.isError).toBe(true)
    expect(textOf(unsupported)).toContain(
      'This operation does not check revisions; send the item without expectedRevision.'
    )
  })

  it('names the right tool and refuses an unknown action', async () => {
    const g = await gateway()
    const wrong = await write(g, {
      resource: 'issue',
      action: 'list',
      items: [{ input: {} }],
    })
    expect(textOf(wrong)).toContain(
      'issue.list is a read operation; call projects_read instead.'
    )
    const unknown = await write(g, {
      resource: 'issue',
      action: 'explode',
      items: [{ input: {} }],
    })
    expect(textOf(unknown)).toContain(
      '"issue" has no action "explode". Actions: '
    )
    expect(textOf(unknown).split('\n')[0]).toBe(
      'issue.explode: 0 of 1 succeeded'
    )
  })

  it('comments on the Issue each item names by ref, several in one call', async () => {
    const g = await gateway()
    g.fetchMock.mockImplementation(async () =>
      Response.json(
        { data: null, error: { code: 'projects/not-found', message: 'Not found' } },
        { status: 404 }
      )
    )
    const create = vi
      .spyOn(g.operator.comments, 'create')
      .mockResolvedValue({ data: mockComment, error: null })
    const refs = ['CORE-1', 'CORE-2', 'CORE-3', 'CORE-4']
    const result = await write(g, {
      resource: 'issue_comment',
      action: 'create',
      items: refs.map((ref) => ({ ref, input: { body: `On ${ref}` } })),
    })
    expect(result.isError, textOf(result)).not.toBe(true)
    expect(
      create.mock.calls.map(([, ref, input]) => [ref, input.body])
    ).toEqual(refs.map((ref) => [ref, `On ${ref}`]))
    expect(textOf(result).split('\n')[0]).toBe(
      'issue_comment.create: 4 of 4 succeeded'
    )
  })

  it('refuses a comment whose ref and input name two Issues, and runs one that repeats it', async () => {
    const g = await gateway()
    g.fetchMock.mockImplementation(async () =>
      Response.json(
        { data: null, error: { code: 'projects/not-found', message: 'Not found' } },
        { status: 404 }
      )
    )
    const create = vi
      .spyOn(g.operator.comments, 'create')
      .mockResolvedValue({ data: mockComment, error: null })
    const comment = (input: Record<string, unknown>) =>
      write(g, {
        resource: 'issue_comment',
        action: 'create',
        items: [{ ref: 'CORE-1', input: { body: 'Text', ...input } }],
      })
    for (const field of ['ref', 'issue']) {
      const refused = await comment({ [field]: 'CORE-2' })
      expect(refused.isError).toBe(true)
      expect(textOf(refused)).toContain(
        `ref "CORE-1" and input.${field} "CORE-2" differ; send one.`
      )
    }
    expect(create).not.toHaveBeenCalled()

    const repeated = await comment({ issue: 'CORE-1' })
    expect(repeated.isError, textOf(repeated)).not.toBe(true)
    expect(create.mock.calls.map((call) => call[1])).toEqual(['CORE-1'])
  })

  it('refuses a ref on a create that has no place for it', async () => {
    const g = await gateway()
    const create = vi.spyOn(g.operator.issues, 'create')
    const result = await write(g, {
      resource: 'issue',
      action: 'create',
      items: [{ ref: 'CORE-1', input: { project: 'CORE', title: 'New' } }],
    })
    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain('issue.create takes no ref')
    expect(create).not.toHaveBeenCalled()
  })

  it('creates an issue_dependency without ref by deriving the target from successorIssueId (PROJ-179)', async () => {
    const g = await gateway()
    const createDep = vi
      .spyOn(g.operator.issueDependencies, 'create')
      .mockResolvedValue({
        data: {
          object: 'issue-dependency',
          id: 'idep_179',
          tenantId: 'tnt_123',
          predecessorIssueId: 'PROJ-177',
          successorIssueId: 'PROJ-178',
          type: 'finish-to-start',
          lagMinutes: 0,
          satisfiedWhen: 'completed',
          createdBy: null,
          createdAt: 1788400000,
        },
        error: null,
      })

    const described = await g.client.callTool({
      name: 'projects_describe',
      arguments: { resource: 'issue_dependency', action: 'create' },
    })
    expect(described.isError).not.toBe(true)
    const schema = (
      described.structuredContent as {
        inputSchema?: { properties?: Record<string, unknown>; required?: string[] }
      }
    )?.inputSchema
    expect(schema?.required).toEqual(
      expect.arrayContaining(['predecessorIssueId', 'successorIssueId'])
    )
    expect(schema?.required).not.toContain('ref')
    expect(schema?.properties).not.toHaveProperty('issue')
    expect(schema?.properties).not.toHaveProperty('issueId')

    const result = await write(g, {
      resource: 'issue_dependency',
      action: 'create',
      items: [
        {
          input: {
            predecessorIssueId: 'PROJ-177',
            successorIssueId: 'PROJ-178',
          },
        },
      ],
    })
    expect(result.isError).not.toBe(true)
    expect(createDep).toHaveBeenCalledWith('org_test_123', 'PROJ-178', {
      predecessorIssueId: 'PROJ-177',
      successorIssueId: 'PROJ-178',
    })
  })
})

describe('projects_write issue.create dry run', () => {
  const dryRun = (
    g: Awaited<ReturnType<typeof gateway>>,
    input: Record<string, unknown> = {}
  ) =>
    write(g, {
      resource: 'issue',
      action: 'create',
      dryRun: true,
      items: [{ input: { title: 'Keep filters', ...input } }],
    })

  const answering = async (
    answer: Awaited<
      ReturnType<
        Awaited<ReturnType<typeof gateway>>['operator']['issues']['check']
      >
    >
  ) => {
    const g = await gateway()
    return {
      g,
      check: vi.spyOn(g.operator.issues, 'check').mockResolvedValue(answer),
      create: vi.spyOn(g.operator.issues, 'create'),
    }
  }

  it('asks the API to check a valid Issue and never creates it', async () => {
    const { g, check, create } = await answering({
      data: { object: 'issue.check', valid: true },
      error: null,
    })
    const result = await dryRun(g)
    expect(result.isError).not.toBe(true)
    expect(textOf(result).split('\n')[0]).toBe(
      'issue.create: 1 of 1 succeeded (dry run)'
    )
    expect(check).toHaveBeenCalledWith(
      'org_test_123',
      expect.objectContaining({ title: 'Keep filters' })
    )
    expect(create).not.toHaveBeenCalled()
  })

  it('refuses an unknown type with the list of types', async () => {
    const { g, create } = await answering({
      data: null,
      error: {
        code: 'projects/work-item-type-not-found',
        message: 'Work item type not found.',
      },
    })
    vi.spyOn(g.operator.workItemTypes, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [mockWorkItemType],
        has_more: false,
        total_count: 1,
        url: '/work-item-types',
      },
      error: null,
    })
    const result = await dryRun(g, { typeKey: 'enhancement' })
    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain('enhancement')
    expect(textOf(result)).toContain('task')
    expect(create).not.toHaveBeenCalled()
  })

  it('answers ok with a note when the API cannot be reached', async () => {
    const { g, create } = await answering({
      data: null,
      error: { code: 'network/offline', message: 'No internet connection.' },
    })
    const result = await dryRun(g)
    expect(result.isError).not.toBe(true)
    expect(textOf(result)).toContain('type and Goal were not checked')
    expect(create).not.toHaveBeenCalled()
  })
})
