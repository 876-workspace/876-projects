import { describe, expect, it } from 'vitest'

import { testResource } from './__fixtures__/resource.js'
import {
  ViewCompileError,
  type ViewCompileContext,
  compileToPrismaOrderBy,
  compileToPrismaWhere,
  type ViewFieldMap,
} from './compile.js'
import type { ViewGroup } from '@876/projects/views'

const context = {
  now: new Date('2026-03-18T15:00:00Z'),
  timeZone: 'UTC',
  userId: 'user_1',
  resource: testResource,
}

const fieldMap: ViewFieldMap = {
  name: { path: 'companyName', nullable: true },
  age: { path: 'age', nullable: true },
  balance: { path: 'balance', nullable: true },
  joined: { path: 'joinedAt', dateStorage: 'date' },
  active: 'isActive',
  tier: { path: 'status', enumValues: { gold: 'GOLD', silver: 'SILVER' } },
  owners: 'owners',
  secret: 'secret',
}

const one = (field: string, operator: string, value?: unknown): ViewGroup =>
  ({
    logic: 'and',
    conditions: [
      { field, operator, ...(value === undefined ? {} : { value }) },
    ],
  }) as ViewGroup

const compile = (tree: ViewGroup, ctx: ViewCompileContext = context) =>
  compileToPrismaWhere(tree, fieldMap, ctx)
const inner = (tree: ViewGroup) => (compile(tree) as { AND: unknown[] }).AND[0]

describe('compileToPrismaWhere', () => {
  it('returns an empty where for no tree or an empty group', () => {
    expect(compileToPrismaWhere(undefined, fieldMap, context)).toEqual({})
    expect(compile({ logic: 'or', conditions: [] })).toEqual({})
  })

  it('compiles text operators case-insensitively', () => {
    expect(inner(one('name', 'contains', 'x'))).toEqual({
      companyName: { contains: 'x', mode: 'insensitive' },
    })
    expect(inner(one('name', 'starts-with', 'x'))).toEqual({
      companyName: { startsWith: 'x', mode: 'insensitive' },
    })
    expect(inner(one('name', 'is', 'x'))).toEqual({
      companyName: { equals: 'x', mode: 'insensitive' },
    })
    expect(inner(one('name', 'does-not-contain', 'x'))).toEqual({
      OR: [
        { companyName: null },
        { NOT: { companyName: { contains: 'x', mode: 'insensitive' } } },
      ],
    })
    expect(inner(one('name', 'is-empty'))).toEqual({
      OR: [{ companyName: null }, { companyName: '' }],
    })
    expect(inner(one('name', 'is-not-empty'))).toEqual({
      AND: [{ companyName: { not: null } }, { companyName: { not: '' } }],
    })
  })

  it('compiles number operators', () => {
    expect(inner(one('age', 'equals', 4))).toEqual({ age: 4 })
    expect(inner(one('age', 'greater-than', 4))).toEqual({ age: { gt: 4 } })
    expect(inner(one('age', 'less-than', 4))).toEqual({ age: { lt: 4 } })
    expect(inner(one('age', 'between', [1, 4]))).toEqual({
      age: { gte: 1, lte: 4 },
    })
    expect(inner(one('age', 'is-empty'))).toEqual({ age: null })
  })

  it('compiles money operators to bigint', () => {
    expect(inner(one('balance', 'equals', '9007199254740993'))).toEqual({
      balance: 9007199254740993n,
    })
    expect(inner(one('balance', 'greater-than', 100))).toEqual({
      balance: { gt: 100n },
    })
    expect(inner(one('balance', 'less-than', '100'))).toEqual({
      balance: { lt: 100n },
    })
    expect(inner(one('balance', 'between', ['1', 5]))).toEqual({
      balance: { gte: 1n, lte: 5n },
    })
    expect(inner(one('balance', 'is-empty'))).toEqual({ balance: null })
  })

  it('compiles date operators and dynamic values', () => {
    const day = (iso: string) => new Date(iso)
    expect(inner(one('joined', 'before', '2026-03-10'))).toEqual({
      joinedAt: { lt: day('2026-03-10T00:00:00Z') },
    })
    expect(inner(one('joined', 'after', '2026-03-10'))).toEqual({
      joinedAt: { gte: day('2026-03-11T00:00:00Z') },
    })
    expect(
      inner(one('joined', 'between', ['2026-03-01', '2026-03-10']))
    ).toEqual({
      joinedAt: {
        gte: day('2026-03-01T00:00:00Z'),
        lt: day('2026-03-11T00:00:00Z'),
      },
    })
    expect(inner(one('joined', 'relative', 'today'))).toEqual({
      joinedAt: {
        gte: day('2026-03-18T00:00:00Z'),
        lt: day('2026-03-19T00:00:00Z'),
      },
    })
    expect(inner(one('joined', 'relative', 'this-week'))).toEqual({
      joinedAt: {
        gte: day('2026-03-16T00:00:00Z'),
        lt: day('2026-03-23T00:00:00Z'),
      },
    })
    expect(inner(one('joined', 'relative', 'this-month'))).toEqual({
      joinedAt: {
        gte: day('2026-03-01T00:00:00Z'),
        lt: day('2026-04-01T00:00:00Z'),
      },
    })
    expect(inner(one('joined', 'relative', 'last-n-days:7'))).toEqual({
      joinedAt: {
        gte: day('2026-03-12T00:00:00Z'),
        lt: day('2026-03-19T00:00:00Z'),
      },
    })
    expect(inner(one('joined', 'relative', 'yesterday'))).toEqual({
      joinedAt: {
        gte: day('2026-03-17T00:00:00Z'),
        lt: day('2026-03-18T00:00:00Z'),
      },
    })
    expect(inner(one('joined', 'after', '2026-03-10T08:00:00Z'))).toEqual({
      joinedAt: { gt: day('2026-03-10T08:00:00Z') },
    })
  })

  it('resolves calendar days in the context timezone', () => {
    const result = compile(one('joined', 'relative', 'today'), {
      ...context,
      now: new Date('2026-03-18T02:00:00Z'),
      timeZone: 'America/Jamaica',
    }) as { AND: Array<{ joinedAt: { gte: Date } }> }
    expect(result.AND[0].joinedAt.gte).toEqual(new Date('2026-03-17T05:00:00Z'))
  })

  it('stores dates as unix seconds when asked', () => {
    const map: ViewFieldMap = {
      joined: { path: 'createdAt', dateStorage: 'unix-seconds' },
    }
    const result = compileToPrismaWhere(
      one('joined', 'before', '2026-03-10'),
      map,
      context
    ) as {
      AND: unknown[]
    }
    expect(result.AND[0]).toEqual({
      createdAt: { lt: BigInt(Date.parse('2026-03-10T00:00:00Z') / 1000) },
    })
  })

  it('compiles boolean, enum and relation operators', () => {
    expect(inner(one('active', 'is', false))).toEqual({ isActive: false })
    expect(inner(one('tier', 'is-any-of', ['gold']))).toEqual({
      status: { in: ['GOLD'] },
    })
    expect(inner(one('tier', 'is-none-of', ['gold', 'silver']))).toEqual({
      status: { notIn: ['GOLD', 'SILVER'] },
    })
    expect(inner(one('owners', 'has-any'))).toEqual({ owners: { some: {} } })
    expect(inner(one('owners', 'has-none'))).toEqual({ owners: { none: {} } })
    expect(inner(one('owners', 'has-any', ['a', 'b']))).toEqual({
      owners: { some: { id: { in: ['a', 'b'] } } },
    })
    expect(inner(one('owners', 'has-any', 'current-user'))).toEqual({
      owners: { some: { id: 'user_1' } },
    })
  })

  it('needs a user id for current-user', () => {
    expect(() =>
      compile(one('owners', 'has-any', 'current-user'), {
        now: context.now,
        resource: context.resource,
      })
    ).toThrow(expect.objectContaining({ code: 'views/missing-context' }))
  })

  it('nests groups and keeps and/or logic', () => {
    const tree: ViewGroup = {
      logic: 'or',
      conditions: [
        { field: 'age', operator: 'equals', value: 1 },
        {
          logic: 'and',
          conditions: [{ field: 'age', operator: 'equals', value: 2 }],
        },
      ],
    }
    expect(compile(tree)).toEqual({ OR: [{ age: 1 }, { AND: [{ age: 2 }] }] })
  })

  it('supports dotted paths and custom builders', () => {
    const map: ViewFieldMap = {
      name: 'customer.name',
      age: ({ operator, value }) => ({
        customFields: { path: ['age'], operator, value },
      }),
    }
    const tree: ViewGroup = {
      logic: 'and',
      conditions: [
        { field: 'name', operator: 'is', value: 'x' },
        { field: 'age', operator: 'greater-than', value: 3 },
      ],
    }
    expect(compileToPrismaWhere(tree, map, context)).toEqual({
      AND: [
        { customer: { name: { equals: 'x', mode: 'insensitive' } } },
        { customFields: { path: ['age'], operator: 'greater-than', value: 3 } },
      ],
    })
  })

  it('throws typed errors for unknown fields and disallowed operators', () => {
    expect(() => compile(one('nope', 'is', 'a'))).toThrow(ViewCompileError)
    expect(() => compile(one('nope', 'is', 'a'))).toThrow(
      expect.objectContaining({ code: 'views/unknown-field', field: 'nope' })
    )
    expect(() =>
      compileToPrismaWhere(one('age', 'equals', 1), {}, context)
    ).toThrow(expect.objectContaining({ code: 'views/unknown-field' }))
    expect(() => compile(one('age', 'contains', 'a'))).toThrow(
      expect.objectContaining({
        code: 'views/disallowed-operator',
        operator: 'contains',
      })
    )
    expect(() => compile(one('secret', 'is', 'a'))).toThrow(
      expect.objectContaining({ code: 'views/unknown-field' })
    )
    expect(() => compile(one('age', 'equals', 'a'))).toThrow(
      expect.objectContaining({ code: 'views/invalid-value' })
    )
  })

  it('rejects over-limit trees', () => {
    let deep: ViewGroup = one('age', 'equals', 1)
    for (let i = 0; i < 3; i += 1) deep = { logic: 'and', conditions: [deep] }
    expect(() => compile(deep)).toThrow(
      expect.objectContaining({ code: 'views/max-depth-exceeded' })
    )
    const wide: ViewGroup = {
      logic: 'and',
      conditions: Array.from({ length: 26 }, () => ({
        field: 'age',
        operator: 'equals' as const,
        value: 1,
      })),
    }
    expect(() => compile(wide)).toThrow(
      expect.objectContaining({ code: 'views/max-conditions-exceeded' })
    )
  })

  it('infers types without a resource', () => {
    const result = compileToPrismaWhere(
      one('balance', 'greater-than', '5'),
      fieldMap,
      { now: context.now }
    )
    expect(result).toEqual({ AND: [{ balance: { gt: 5n } }] })
  })
})

describe('compileToPrismaOrderBy', () => {
  const sortMap = {
    name: 'companyName',
    age: (direction: 'asc' | 'desc') => ({ profile: { age: direction } }),
    id: 'id',
  }

  it('maps sorts and adds an id tiebreak', () => {
    expect(
      compileToPrismaOrderBy(
        [
          { field: 'name', direction: 'desc' },
          { field: 'age', direction: 'asc' },
        ],
        sortMap
      )
    ).toEqual([
      { companyName: 'desc' },
      { profile: { age: 'asc' } },
      { id: 'desc' },
    ])
  })

  it('expands a builder that returns several clauses in order', () => {
    expect(
      compileToPrismaOrderBy([{ field: 'person', direction: 'desc' }], {
        person: (direction) => [
          { firstName: direction },
          { lastName: direction },
        ],
      })
    ).toEqual([{ firstName: 'desc' }, { lastName: 'desc' }, { id: 'desc' }])
  })

  it('returns just the tiebreak with no sort and does not duplicate it', () => {
    expect(compileToPrismaOrderBy(undefined, sortMap)).toEqual([{ id: 'asc' }])
    expect(
      compileToPrismaOrderBy([{ field: 'id', direction: 'desc' }], sortMap)
    ).toEqual([{ id: 'desc' }])
  })

  it('throws for fields without a mapping', () => {
    expect(() =>
      compileToPrismaOrderBy([{ field: 'zzz', direction: 'asc' }], sortMap)
    ).toThrow(expect.objectContaining({ code: 'views/invalid-sort' }))
  })
})
