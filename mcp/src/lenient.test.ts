import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { coercedFields, deferredInputError, lenientSchema } from './lenient.js'
import { connectedGateway } from './gateway/test-support.js'

describe('MCP input normalization', () => {
  it('coerces session, issue and docs style fields and records their paths', async () => {
    const schema = lenientSchema(
      z.object({
        limit: z.number().int(),
        active: z.boolean(),
        parent: z.number().nullable(),
        changedPaths: z.array(z.string()),
        units: z.array(z.object({ unitKey: z.string() })),
      })
    )
    const result = await schema['~standard'].validate({
      limit: '5',
      active: 'false',
      parent: 'null',
      changed_paths: 'a.ts',
      units: '[{"unitKey":"one"}]',
    })
    expect(result.issues).toBeUndefined()
    if (!('value' in result)) throw new Error('Expected valid input')
    expect(result.value).toEqual({
      limit: 5,
      active: false,
      parent: null,
      changedPaths: ['a.ts'],
      units: [{ unitKey: 'one' }],
    })
    expect(coercedFields(result.value)).toEqual(
      expect.arrayContaining([
        'limit',
        'active',
        'parent',
        'changedPaths',
        'units',
      ])
    )
  })

  it('keeps valid strings and rejects ambiguous or conflicting inputs', async () => {
    const schema = lenientSchema(
      z.object({
        text: z.string(),
        count: z.number().int(),
        changedPaths: z.array(z.string()),
      })
    )
    const valid = await schema['~standard'].validate({
      text: 'null',
      count: 5,
      changedPaths: ['true'],
    })
    if (!('value' in valid)) throw new Error('Expected valid input')
    expect(valid.value).toEqual({
      text: 'null',
      count: 5,
      changedPaths: ['true'],
    })
    for (const input of [
      { text: 'x', count: '', changedPaths: ['a'] },
      { text: 'x', count: 5, changedPaths: '[broken' },
      { text: 'x', count: 5, changedPaths: ['a'], changed_paths: ['b'] },
    ]) {
      const result = await schema['~standard'].validate(input)
      expect(result.issues?.[0]?.message).toMatch(
        /(count|changedPaths).*expected.*e\.g\./
      )
    }
  })

  it('describes enum and type errors with field and example', async () => {
    const schema = lenientSchema(
      z.object({ priority: z.enum(['high', 'low']), enabled: z.boolean() })
    )
    const result = await schema['~standard'].validate({
      priority: 'urgent',
      enabled: 'perhaps',
    })
    expect(result.issues?.[0]?.message).toContain(
      'priority: accepted values: high, low, e.g.'
    )
    expect(result.issues?.[0]?.message).toContain(
      'enabled: expected boolean, e.g. true'
    )
  })

  it('rejects conflicting aliases inside JSON-encoded objects', async () => {
    const schema = lenientSchema(
      z.object({ item: z.object({ unitKey: z.string() }) })
    )
    const result = await schema['~standard'].validate({
      item: '{"unitKey":"one","unit_key":"two"}',
    })
    expect(result.issues?.[0]?.message).toContain('item: expected object')
  })
})

describe('unknown field errors', () => {
  it('list every allowed field of every list operation, naming the search field', async () => {
    const g = await connectedGateway()
    try {
      const lists = g.registry.list().filter((op) => op.action === 'list')
      expect(lists.length).toBeGreaterThan(30)
      for (const op of lists) {
        const result = await op.inputSchema['~standard'].validate({
          zz_unknown: 1,
        })
        const message = result.issues
          ? result.issues.map((issue) => issue.message).join('\n')
          : (deferredInputError(result.value) ?? '')
        const keys = Object.keys(op.inputSchema.shape).map((key) =>
          key === 'q' ? 'q (search field)' : key
        )
        expect(message, op.id).toContain(
          `allowed fields: ${keys.join(', ') || 'none'},`
        )
        const dispatched = await g.registry.validate(op.id, { zz_unknown: 1 })
        expect(dispatched.ok, op.id).toBe(false)
        if (!dispatched.ok)
          expect(JSON.stringify(dispatched.result), op.id).toContain(
            `allowed fields: ${keys.join(', ') || 'none'},`
          )
      }
      const issueList = lists.find((op) => op.id === 'issue.list')
      if (!issueList) throw new Error('issue.list is not registered')
      const query = await issueList.inputSchema['~standard'].validate({
        query: 'ship',
      })
      const queryMessage = query.issues
        ? query.issues.map((issue) => issue.message).join('\n')
        : (deferredInputError(query.value) ?? '')
      expect(queryMessage).toContain('unknown field query')
      expect(queryMessage).toContain('q (search field)')
    } finally {
      await g.close()
    }
  })
})
