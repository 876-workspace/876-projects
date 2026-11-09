import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { definePreference } from './definitions.js'
import { resolvePreference } from './resolver.js'

const def = definePreference({
  key: 'test.mode',
  group: 'planning',
  label: 'Test',
  description: 'Test-only preference.',
  scopes: ['organization', 'team', 'project', 'user'],
  schema: z.enum(['a', 'b', 'c']),
  default: 'a',
  enforced: false,
  agentVisible: false,
})
const orgOnly = definePreference({
  key: 'test.org',
  group: 'planning',
  label: 'Test',
  description: 'Org-only.',
  scopes: ['organization'],
  schema: z.string(),
  default: 'x',
  enforced: false,
  agentVisible: false,
})
const ctx = {
  organizationId: 'o1',
  projectId: 'p1',
  teamIds: ['t1', 't2'],
  userId: 'u1',
}
const row = (
  scopeType: 'organization' | 'team' | 'project' | 'user',
  scopeId: string,
  value: string,
  locked = false,
  key = 'test.mode',
  revision = 1
) => ({ key, scopeType, scopeId, value, locked, revision })

describe('resolvePreference', () => {
  it('returns the default when nothing is stored', () => {
    expect(resolvePreference(def, [], ctx)).toMatchObject({
      value: 'a',
      source: 'default',
      lockedBy: null,
      revision: null,
      enforced: false,
    })
  })
  it('prefers project over team over organization', () => {
    const rows = [
      row('organization', 'o1', 'b'),
      row('team', 't1', 'c'),
      row('project', 'p1', 'a'),
    ]
    expect(resolvePreference(def, rows, ctx)).toMatchObject({
      source: 'project',
      revision: 1,
      enforced: false,
    })
    expect(resolvePreference(def, rows.slice(0, 2), ctx)).toMatchObject({
      source: 'team',
      value: 'c',
      revision: 1,
      enforced: false,
    })
    expect(resolvePreference(def, rows.slice(0, 1), ctx)).toMatchObject({
      value: 'b',
      revision: 1,
      enforced: false,
    })
  })
  it('first team in order wins', () => {
    const rows = [row('team', 't2', 'c'), row('team', 't1', 'b')]
    expect(resolvePreference(def, rows, ctx)).toMatchObject({
      sourceScopeId: 't1',
      value: 'b',
      revision: 1,
      enforced: false,
    })
  })
  it('a broader lock wins over narrower values', () => {
    const rows = [row('team', 't1', 'b', true), row('project', 'p1', 'c')]
    expect(resolvePreference(def, rows, ctx)).toMatchObject({
      source: 'team',
      value: 'b',
      lockedBy: 'team',
      revision: 1,
      enforced: false,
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
      revision: 1,
      enforced: false,
    })
  })
  it('a lock at the narrowest scope reports no override', () => {
    const rows = [row('project', 'p1', 'c', true)]
    expect(resolvePreference(def, rows, ctx)).toMatchObject({
      lockedBy: null,
      revision: 1,
      enforced: false,
    })
  })
  it('ignores rows outside the context, other keys and disallowed scopes', () => {
    const rows = [
      row('organization', 'other-org', 'b'),
      row('team', 'other-team', 'b'),
      row('project', 'other-project', 'b'),
      row('organization', 'o1', 'b', false, 'test.other'),
    ]
    expect(resolvePreference(def, rows, ctx)).toMatchObject({
      source: 'default',
      revision: null,
      enforced: false,
    })
    expect(
      resolvePreference(
        orgOnly,
        [row('project', 'p1', 'z', false, 'test.org')],
        ctx
      )
    ).toMatchObject({
      source: 'default',
      revision: null,
      enforced: false,
    })
  })
  it('ignores project rows when no project is given', () => {
    const rows = [row('project', 'p1', 'c')]
    expect(
      resolvePreference(def, rows, { organizationId: 'o1' })
    ).toMatchObject({
      source: 'default',
      revision: null,
      enforced: false,
    })
  })
  it('a user row for u1 beats a project row', () => {
    const rows = [row('project', 'p1', 'b'), row('user', 'u1', 'c')]
    expect(resolvePreference(def, rows, ctx)).toMatchObject({
      source: 'user',
      sourceScopeId: 'u1',
      value: 'c',
      revision: 1,
      enforced: false,
    })
  })
  it('a user row for u2 is ignored', () => {
    const rows = [row('user', 'u2', 'c')]
    expect(resolvePreference(def, rows, ctx)).toMatchObject({
      source: 'default',
      value: 'a',
      revision: null,
      enforced: false,
    })
  })
  it('with no userId in context, user rows are ignored', () => {
    const rows = [row('user', 'u1', 'c')]
    expect(
      resolvePreference(def, rows, { organizationId: 'o1', projectId: 'p1' })
    ).toMatchObject({
      source: 'default',
      value: 'a',
      revision: null,
      enforced: false,
    })
  })
  it('a locked organization row beats a user row, and lockedBy is organization', () => {
    const rows = [row('organization', 'o1', 'b', true), row('user', 'u1', 'c')]
    expect(resolvePreference(def, rows, ctx)).toMatchObject({
      source: 'organization',
      sourceScopeId: 'o1',
      value: 'b',
      lockedBy: 'organization',
      revision: 1,
      enforced: false,
    })
  })
  it('revision is the winners revision, or null for the default', () => {
    expect(resolvePreference(def, [], ctx).revision).toBeNull()
    const rows = [row('project', 'p1', 'b', false, 'test.mode', 42)]
    expect(resolvePreference(def, rows, ctx).revision).toBe(42)
  })
  it('ignores a stored value that no longer matches the definition schema', () => {
    const rows = [row('project', 'p1', 'not-an-option')]
    expect(resolvePreference(def, rows, ctx)).toMatchObject({
      source: 'default',
      revision: null,
    })
  })
  it('ignores user rows when the definition does not allow the user scope', () => {
    const rows = [row('user', 'u1', 'z', false, 'test.org')]
    expect(resolvePreference(orgOnly, rows, ctx).source).toBe('default')
  })
  it('a locked project row beats a user row and reports lockedBy project', () => {
    const rows = [row('project', 'p1', 'b', true), row('user', 'u1', 'c')]
    expect(resolvePreference(def, rows, ctx)).toMatchObject({
      source: 'project',
      value: 'b',
      lockedBy: 'project',
    })
  })
  it('a locked user row with nothing narrower reports no override', () => {
    const rows = [row('user', 'u1', 'c', true), row('project', 'p1', 'b')]
    expect(resolvePreference(def, rows, ctx)).toMatchObject({
      source: 'user',
      lockedBy: null,
    })
  })
  it('reports the definition enforced flag', () => {
    const enforced = { ...def, enforced: true }
    expect(resolvePreference(enforced, [], ctx).enforced).toBe(true)
    expect(
      resolvePreference(enforced, [row('user', 'u1', 'c')], ctx).enforced
    ).toBe(true)
  })
  it('an edition lock beats a locked organization row and a user row', () => {
    const rows = [row('organization', 'o1', 'b', true), row('user', 'u1', 'c')]
    const editionLocks = [{ key: 'test.mode', value: 'a' }]
    expect(resolvePreference(def, rows, ctx, editionLocks)).toMatchObject({
      key: 'test.mode',
      value: 'a',
      source: 'edition',
      sourceScopeId: null,
      lockedBy: 'edition',
      revision: null,
      enforced: false,
    })
  })
  it('an invalid lock value is ignored', () => {
    const rows = [row('organization', 'o1', 'b', true), row('user', 'u1', 'c')]
    const editionLocks = [{ key: 'test.mode', value: 'invalid_value' }]
    expect(resolvePreference(def, rows, ctx, editionLocks)).toMatchObject({
      source: 'organization',
      sourceScopeId: 'o1',
      value: 'b',
      lockedBy: 'organization',
      revision: 1,
      enforced: false,
    })
  })
})
