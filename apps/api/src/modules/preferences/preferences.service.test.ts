import { beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { definePreference } from '@876/projects/preferences'

const store: Array<Record<string, unknown>> = []
vi.mock('../delivery/index.js', () => ({
  resolveEnabledTenant: async () => ({ data: { id: 'tenant1' }, error: null }),
}))
vi.mock('./preferences.repository.js', () => ({
  listValues: async () => store,
  leadTeamId: async () => 'lead',
  upsertValue: async (input: Record<string, unknown>) => {
    store.push(input)
    return input
  },
  removeValue: async () => true,
  teamInTenant: async (_t: string, id: string) => id === 'team_in',
  projectInTenant: async (_t: string, id: string) => id === 'prj_in',
}))

import * as service from './preferences.service.js'
import { preferenceDefinitions } from '@876/projects/preferences'

const defs = [
  definePreference({
    key: 'test.mode',
    description: 'Test-only.',
    scopes: ['organization', 'project'],
    schema: z.enum(['a', 'b']),
    default: 'a',
  }),
]
const isError = (v: unknown): v is { code: string } =>
  !!v && typeof v === 'object' && 'code' in v

describe('preferences service', () => {
  beforeEach(() => {
    store.length = 0
  })
  it('ships an empty catalog', async () => {
    expect(preferenceDefinitions).toHaveLength(0)
    expect(await service.list('o1', {})).toEqual([])
  })
  it('rejects unknown keys', async () => {
    const r = await service.set(
      'o1',
      'nope',
      { scopeType: 'organization', scopeId: 'o1', value: 'a' },
      'actor',
      defs
    )
    expect(isError(r) && r.code).toBe('projects/preference-unknown')
  })
  it('rejects disallowed scopes and invalid values', async () => {
    const scope = await service.set(
      'o1',
      'test.mode',
      { scopeType: 'team', scopeId: 't1', value: 'a' },
      'actor',
      defs
    )
    expect(isError(scope) && scope.code).toBe(
      'projects/preference-scope-invalid'
    )
    const value = await service.set(
      'o1',
      'test.mode',
      { scopeType: 'organization', scopeId: 'o1', value: 'zzz' },
      'actor',
      defs
    )
    expect(isError(value) && value.code).toBe(
      'projects/preference-value-invalid'
    )
    expect(store).toHaveLength(0)
  })
  it('rejects organization scope for another organization', async () => {
    const r = await service.set(
      'o1',
      'test.mode',
      { scopeType: 'organization', scopeId: 'o2', value: 'a' },
      'actor',
      defs
    )
    expect(isError(r) && r.code).toBe('projects/preference-scope-invalid')
  })
  it('stores a valid value and resolves it', async () => {
    await service.set(
      'o1',
      'test.mode',
      { scopeType: 'organization', scopeId: 'o1', value: 'b' },
      'actor',
      defs
    )
    const r = await service.retrieve('o1', 'test.mode', {}, defs)
    expect(r).toMatchObject({ value: 'b', source: 'organization' })
  })
  it('rejects a project scope outside the tenant', async () => {
    const r = await service.set(
      'o1',
      'test.mode',
      { scopeType: 'project', scopeId: 'prj_other', value: 'b' },
      null,
      defs
    )
    expect(isError(r) && r.code).toBe('projects/preference-scope-invalid')
    expect(store).toHaveLength(0)
  })
})
