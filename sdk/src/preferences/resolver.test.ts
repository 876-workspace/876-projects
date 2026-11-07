import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { definePreference } from './definitions.js'
import { resolvePreference } from './resolver.js'

const def = definePreference({
  key: 'test.mode',
  description: 'Test-only preference.',
  scopes: ['organization', 'team', 'project'],
  schema: z.enum(['a', 'b', 'c']),
  default: 'a',
})
const orgOnly = definePreference({
  key: 'test.org',
  description: 'Org-only.',
  scopes: ['organization'],
  schema: z.string(),
  default: 'x',
})
const ctx = { organizationId: 'o1', projectId: 'p1', teamIds: ['t1', 't2'] }
const row = (
  scopeType: 'organization' | 'team' | 'project',
  scopeId: string,
  value: string,
  locked = false,
  key = 'test.mode'
) => ({ key, scopeType, scopeId, value, locked })

describe('resolvePreference', () => {
  it('returns the default when nothing is stored', () => {
    expect(resolvePreference(def, [], ctx)).toMatchObject({
      value: 'a',
      source: 'default',
      lockedBy: null,
    })
  })
  it('prefers project over team over organization', () => {
    const rows = [
      row('organization', 'o1', 'b'),
      row('team', 't1', 'c'),
      row('project', 'p1', 'a'),
    ]
    expect(resolvePreference(def, rows, ctx).source).toBe('project')
    expect(resolvePreference(def, rows.slice(0, 2), ctx)).toMatchObject({
      source: 'team',
      value: 'c',
    })
    expect(resolvePreference(def, rows.slice(0, 1), ctx).value).toBe('b')
  })
  it('first team in order wins', () => {
    const rows = [row('team', 't2', 'c'), row('team', 't1', 'b')]
    expect(resolvePreference(def, rows, ctx)).toMatchObject({
      sourceScopeId: 't1',
      value: 'b',
    })
  })
  it('a broader lock wins over narrower values', () => {
    const rows = [row('team', 't1', 'b', true), row('project', 'p1', 'c')]
    expect(resolvePreference(def, rows, ctx)).toMatchObject({
      source: 'team',
      value: 'b',
      lockedBy: 'team',
    })
  })
  it('broadest lock wins when several are locked', () => {
    const rows = [
      row('organization', 'o1', 'b', true),
      row('team', 't1', 'c', true),
      row('project', 'p1', 'a'),
    ]
    expect(resolvePreference(def, rows, ctx)).toMatchObject({
      source: 'organization',
      value: 'b',
      lockedBy: 'organization',
    })
  })
  it('a lock at the narrowest scope reports no override', () => {
    const rows = [row('project', 'p1', 'c', true)]
    expect(resolvePreference(def, rows, ctx).lockedBy).toBeNull()
  })
  it('ignores rows outside the context, other keys and disallowed scopes', () => {
    const rows = [
      row('organization', 'other-org', 'b'),
      row('team', 'other-team', 'b'),
      row('project', 'other-project', 'b'),
      row('organization', 'o1', 'b', false, 'test.other'),
    ]
    expect(resolvePreference(def, rows, ctx).source).toBe('default')
    expect(
      resolvePreference(
        orgOnly,
        [row('project', 'p1', 'z', false, 'test.org')],
        ctx
      ).source
    ).toBe('default')
  })
  it('ignores project rows when no project is given', () => {
    const rows = [row('project', 'p1', 'c')]
    expect(resolvePreference(def, rows, { organizationId: 'o1' }).source).toBe(
      'default'
    )
  })
})
