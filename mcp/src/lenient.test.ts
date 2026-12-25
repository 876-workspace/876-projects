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
        const listed = /allowed fields: (.*?), e\.g\./.exec(message)?.[1]
        const names = (listed ?? '').split(', ')
        // At most 12 names, then how many more there are.
        if (keys.length > 12)
          expect(names.pop(), op.id).toBe(`and ${keys.length - 12} more`)
        expect(names, op.id).toHaveLength(Math.min(keys.length, 12) || 1)
        expect([...keys, 'none'], op.id).toEqual(expect.arrayContaining(names))
        const dispatched = await g.registry.validate(op.id, { zz_unknown: 1 })
        expect(dispatched.ok, op.id).toBe(false)
        if (!dispatched.ok)
          expect(JSON.stringify(dispatched.result), op.id).toContain(
            'allowed fields: '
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
      expect(queryMessage).toMatch(/allowed fields: .*\bsearch\b/)
    } finally {
      await g.close()
    }
  })
})
