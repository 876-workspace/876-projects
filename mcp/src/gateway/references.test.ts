import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

import { referenceFields } from '../tool-input.js'
import { connectedGateway } from './test-support.js'

let close: (() => Promise<void>) | undefined
afterEach(async () => {
  vi.restoreAllMocks()
  await close?.()
  close = undefined
})

const RECORD_NAMES = ['project', 'goal', 'issue', 'plan', 'run', 'brief']
const EARLIER = [
  'projectId',
  'projectKey',
  'goalId',
  'goalKey',
  'issueId',
  'issueKey',
  'planId',
  'runId',
  'briefId',
  'typeKey',
]

describe('one name for each record', () => {
  it('publishes no earlier record name and accepts a project key on every operation that takes a project', async () => {
    const g = await connectedGateway()
    close = g.close
    vi.spyOn(g.operator.projects, 'retrieve').mockResolvedValue({
      data: { id: 'prj_resolved', key: 'PROJ' },
      error: null,
    } as never)
    const takesProject = g.registry
      .list()
      .filter((op) =>
        referenceFields(op.inputSchema).some(
          (field) => field.published === 'project' && field.internal === 'projectId'
        )
      )
    expect(takesProject.length).toBeGreaterThan(50)
    for (const op of g.registry.list()) {
      const shape = Object.keys(op.inputSchema.shape)
      for (const name of EARLIER)
        if (!RECORD_NAMES.some((record) => shape.includes(record)) || name.startsWith('type'))
          expect(shape, `${op.id} publishes ${name}`).not.toContain(name)
    }
    for (const op of takesProject) {
      const handler = vi.spyOn(op, 'handler').mockResolvedValue({ content: [] })
      const json = z.toJSONSchema(op.inputSchema, { io: 'input', unrepresentable: 'any' }) as {
        required?: string[]
      }
      // Only `project` is filled: an operation that needs more refuses, and
      // either way the key never reaches its handler unresolved.
      await g.registry.dispatchOperation(op, { project: 'PROJ' }, {} as never)
      for (const [args] of handler.mock.calls)
        expect((args as { project?: unknown }).project, op.id).toBe('prj_resolved')
      if (!(json.required ?? []).some((name) => name !== 'project'))
        expect(handler, op.id).toHaveBeenCalled()
    }
  })

  it('names the input to use for an unknown one', async () => {
    const g = await connectedGateway()
    close = g.close
    const result = await g.registry.validate('plan.get', {
      project: 'prj_1',
      planId: 'plan_1',
    })
    expect(JSON.stringify(result)).toContain('Unknown field `planId`; use `plan`')
  })
})

describe('summary view', () => {
  it('keeps one record of every read resource within 1,500 characters and leaves out its description', async () => {
    const { projectResult, MAX_SUMMARY_RECORD } = await import('./projection.js')
    const g = await connectedGateway()
    close = g.close
    const long = (word: string) => `${word} `.repeat(2_000)
    const resources = [
      ...new Set(
        g.registry
          .list()
          .filter((op) => op.route === 'read')
          .map((op) => op.resource)
      ),
    ]
    expect(resources.length).toBeGreaterThan(40)
    for (const resource of resources) {
      const record = {
        id: `${resource}_1`,
        key: 'PROJ-1',
        title: long('title'),
        name: long('name'),
        summary: long('summary'),
        statement: long('statement'),
        text: long('text'),
        reason: long('reason'),
        status: 'open',
        description: long('description'),
        bodyMarkdown: long('body'),
      }
      const projected = projectResult(
        {
          content: [{ type: 'text', text: 'raw' }],
          structuredContent: { [resource]: record },
        },
        { view: 'summary' }
      )
      const kept = (projected.structuredContent as Record<string, unknown>)[
        resource
      ]
      expect(JSON.stringify(kept).length, resource).toBeLessThanOrEqual(
        MAX_SUMMARY_RECORD
      )
      expect(JSON.stringify(projected), resource).not.toContain('description')
    }
  })
})
