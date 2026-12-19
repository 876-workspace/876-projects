import { PROJECTS_MODULE_CATALOG, moduleSetupPreferenceKey } from '@876/projects/settings-catalog'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import {
  definePreference,
  VIEW_PREFERENCES_KEY,
} from '@876/projects/preferences'

type Row = Record<string, unknown> & { revision: number }
const store: Row[] = []
const audits: Array<Record<string, unknown>> = []
const bump = vi.hoisted(() => vi.fn())
const listValues = vi.hoisted(() => vi.fn())
vi.mock('../delivery/index.js', () => ({
  resolveEnabledTenant: async () => ({ data: { id: 'tenant1' }, error: null }),
}))
vi.mock('../guidance/index.js', () => ({
  bumpGuidanceVersion: bump,
}))
vi.mock('./preferences.repository.js', () => ({
  listValues,
  leadTeamId: async () => 'lead',
  upsertValue: async (input: Record<string, unknown>) => {
    const existing = store.find(
      (r) =>
        r.key === input.key &&
        r.scopeType === input.scopeType &&
        r.scopeId === input.scopeId
    )
    const current = existing?.revision ?? 0
    if (
      input.expectedRevision !== undefined &&
      input.expectedRevision !== current
    )
      return { conflict: true, revision: current }
    const value = { ...input, revision: current + 1 } as Row
    if (existing) store.splice(store.indexOf(existing), 1)
    store.push(value)
    audits.push({ action: 'set', revision: value.revision })
    return { conflict: false, value }
  },
  removeValue: async (input: Record<string, unknown>) => {
    const existing = store.find(
      (r) => r.key === input.key && r.scopeId === input.scopeId
    )
    if (!existing) return { conflict: false, cleared: false }
    if (
      input.expectedRevision !== undefined &&
      input.expectedRevision !== existing.revision
    )
      return { conflict: true, revision: existing.revision }
    store.splice(store.indexOf(existing), 1)
    audits.push({ action: 'clear' })
    return { conflict: false, cleared: true }
  },
  teamInTenant: async (_t: string, id: string) => id === 'team_in',
  projectInTenant: async (_t: string, id: string) => id === 'prj_in',
}))

import * as service from './preferences.service.js'
import { preferenceDefinitions } from '@876/projects/preferences'
import { allPreferenceDefinitions } from '../../extensions/preference-definitions.js'
import { setProvidersForTest } from '../../providers/index.js'

const defs = [
  definePreference({
    key: 'test.mode',
    description: 'Test-only.',
    scopes: ['organization', 'team', 'project', 'user'],
    schema: z.enum(['a', 'b']),
    default: 'a',
    group: 'writing',
    label: 'Test mode',
    enforced: false,
    agentVisible: false,
  }),
  definePreference({
    key: 'test.visible',
    description: 'Test-only.',
    scopes: ['organization'],
    schema: z.string(),
    default: 'x',
    group: 'writing',
    label: 'Visible',
    enforced: false,
    agentVisible: true,
    agentLabel: 'visible',
    display: (v) => String(v),
  }),
]
const isError = (v: unknown): v is { code: string; details?: unknown } =>
  !!v && typeof v === 'object' && 'code' in v
const service_ = { userId: null, permissions: [], appId: 'service' }
const member = (userId: string, permissions: string[] = []) => ({
  userId,
  permissions,
  appId: null,
})
const org = (value: unknown, scopeType = 'organization', scopeId = 'o1') => ({
  scopeType: scopeType as 'organization',
  scopeId,
  value,
})

describe('preferences service', () => {
  beforeEach(() => {
    setProvidersForTest()
    store.length = 0
    audits.length = 0
    bump.mockReset()
    listValues.mockImplementation(
      async (
        _o: string,
        _k: unknown,
        scope?: { excludeUserIdsOtherThan?: string | null }
      ) =>
        store.filter(
          (r) =>
            scope?.excludeUserIdsOtherThan === undefined ||
            r.scopeType !== 'user' ||
            r.scopeId === scope.excludeUserIdsOtherThan
        )
    )
  })
  it('ships the catalog', () => {
    const keys = preferenceDefinitions.map((definition) => definition.key)
    expect(new Set(keys).size).toBe(keys.length)
    expect(keys).not.toContain('docs.depth')
    expect(keys.length).toBeGreaterThanOrEqual(25)
    expect(preferenceDefinitions.filter((row) => row.group === 'module-setup').map((row) => row.key))
      .toEqual(PROJECTS_MODULE_CATALOG.map((module) => moduleSetupPreferenceKey(module.key)))
    const access = preferenceDefinitions.filter((item) => item.key.startsWith('delegation.access.'))
    expect(access).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: 'delegation.access.organization', scopes: ['organization'], default: 'trusted', enforced: true }),
      expect.objectContaining({ key: 'delegation.access.personal', scopes: ['user'], default: 'trusted', enforced: true }),
    ]))
    expect(new Set(preferenceDefinitions.map((item) => item.key)).size).toBe(preferenceDefinitions.length)
    expect(
      preferenceDefinitions.find(
        (definition) => definition.key === VIEW_PREFERENCES_KEY
      )
    ).toMatchObject({ scopes: ['user'], default: {}, agentVisible: false })
  })
  it('rejects unknown keys', async () => {
    const r = await service.set('o1', 'nope', org('a'), service_, defs)
    expect(isError(r) && r.code).toBe('projects/preference-unknown')
  })
  it('rejects disallowed scopes and invalid values', async () => {
    const scope = await service.set(
      'o1',
      'test.visible',
      org('a', 'team', 'team_in'),
      service_,
      defs
    )
    expect(isError(scope) && scope.code).toBe(
      'projects/preference-scope-invalid'
    )
    const value = await service.set(
      'o1',
      'test.mode',
      org('zzz'),
      service_,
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
      org('a', 'organization', 'o2'),
      service_,
      defs
    )
    expect(isError(r) && r.code).toBe('projects/preference-scope-invalid')
  })
  it('rejects a project scope outside the tenant', async () => {
    const r = await service.set(
      'o1',
      'test.mode',
      org('b', 'project', 'prj_other'),
      service_,
      defs
    )
    expect(isError(r) && r.code).toBe('projects/preference-scope-invalid')
    expect(store).toHaveLength(0)
  })
  it('stores a valid value and resolves it', async () => {
    await service.set('o1', 'test.mode', org('b'), service_, defs)
    const r = await service.retrieve('o1', 'test.mode', {}, service_, defs)
    expect(r).toMatchObject({ value: 'b', source: 'organization' })
  })
  it('lets a user set their own value but not another user’s', async () => {
    const own = await service.set(
      'o1',
      'test.mode',
      org('b', 'user', 'u1'),
      member('u1'),
      defs
    )
    expect(isError(own)).toBe(false)
    const other = await service.set(
      'o1',
      'test.mode',
      org('b', 'user', 'u2'),
      member('u1', ['settings.edit']),
      defs
    )
    expect(isError(other) && other.code).toBe('projects/preference-forbidden')
    const service_user = await service.set(
      'o1',
      'test.mode',
      org('b', 'user', 'u2'),
      service_,
      defs
    )
    expect(isError(service_user) && service_user.code).toBe(
      'projects/preference-forbidden'
    )
  })
  it('requires settings.edit for organization scope unless a service calls', async () => {
    const denied = await service.set(
      'o1',
      'test.mode',
      org('b'),
      member('u1'),
      defs
    )
    expect(isError(denied) && denied.code).toBe('projects/preference-forbidden')
    for (const actor of [member('u1', ['settings.edit']), service_]) {
      const ok = await service.set('o1', 'test.mode', org('b'), actor, defs)
      expect(isError(ok)).toBe(false)
    }
  })
  it('persists module review only as a boolean organization preference writable by settings admins', async () => {
    const key = moduleSetupPreferenceKey('projects')
    const initial = await service.retrieve('o1', key, {}, service_)
    expect(initial).toMatchObject({ value: false, source: 'default' })
    const denied = await service.set('o1', key, org(true), member('u1'))
    expect(isError(denied) && denied.code).toBe('projects/preference-forbidden')
    expect(isError(await service.set('o1', key, org('true'), service_))).toBe(true)
    const set = await service.set('o1', key, org(true), member('u1', ['settings.edit']))
    expect(isError(set)).toBe(false)
    expect(await service.retrieve('o1', key, {}, service_)).toMatchObject({
      source: 'organization', value: true,
    })
  })

  it('checks expectedRevision', async () => {
    const first = await service.set(
      'o1',
      'test.mode',
      { ...org('a'), expectedRevision: 0 },
      service_,
      defs
    )
    expect(isError(first)).toBe(false)
    await service.set('o1', 'test.mode', org('b'), service_, defs)
    const stale = await service.set(
      'o1',
      'test.mode',
      { ...org('a'), expectedRevision: 1 },
      service_,
      defs
    )
    expect(isError(stale) && stale.code).toBe(
      'projects/preference-revision-conflict'
    )
    expect(isError(stale) && stale.details).toEqual({ revision: 2 })
  })
  it('rejects a narrower write under a locked organization row', async () => {
    store.push({
      key: 'test.mode',
      scopeType: 'organization',
      scopeId: 'o1',
      locked: true,
      value: 'a',
      revision: 1,
    })
    const r = await service.set(
      'o1',
      'test.mode',
      org('b', 'project', 'prj_in'),
      service_,
      defs
    )
    expect(isError(r) && r.code).toBe('projects/preference-locked')
    expect(isError(r) && r.details).toEqual({ lockedBy: 'organization' })
    const u = await service.set(
      'o1',
      'test.mode',
      org('b', 'user', 'u1'),
      member('u1'),
      defs
    )
    expect(isError(u) && u.code).toBe('projects/preference-locked')
  })
  it('allows locked only on organization or team', async () => {
    const r = await service.set(
      'o1',
      'test.mode',
      { ...org('b', 'project', 'prj_in'), locked: true },
      service_,
      defs
    )
    expect(isError(r) && r.code).toBe('projects/preference-scope-invalid')
  })
  it('bumps the guidance version and audits each change once', async () => {
    await service.set('o1', 'test.mode', org('b'), service_, defs)
    expect(bump).toHaveBeenCalledTimes(1)
    expect(audits).toHaveLength(1)
    await service.clear(
      'o1',
      'test.mode',
      { scopeType: 'organization', scopeId: 'o1' },
      service_,
      defs
    )
    expect(bump).toHaveBeenCalledTimes(2)
    expect(audits.map((a) => a.action)).toEqual(['set', 'clear'])
    await service.clear(
      'o1',
      'test.mode',
      { scopeType: 'organization', scopeId: 'o1' },
      service_,
      defs
    )
    expect(bump).toHaveBeenCalledTimes(2)
  })
  it('persists named views for only the member and does not invalidate agent guidance', async () => {
    const value = {
      'issues.status': {
        defaultViewRef: 'system:started',
        favoriteViewRefs: ['saved:view_1'],
      },
    }
    const input = {
      scopeType: 'user' as const,
      scopeId: 'u1',
      value,
      expectedRevision: 0,
    }
    expect(
      await service.set('o1', VIEW_PREFERENCES_KEY, input, member('u2'))
    ).toMatchObject({ code: 'projects/preference-forbidden' })
    expect(
      await service.set('o1', VIEW_PREFERENCES_KEY, input, member('u1'))
    ).toMatchObject({ scopeId: 'u1', value, revision: 1 })
    expect(
      await service.retrieve(
        'o1',
        VIEW_PREFERENCES_KEY,
        { userId: 'u1' },
        member('u1')
      )
    ).toMatchObject({ value, source: 'user' })
    expect(
      await service.retrieve(
        'o1',
        VIEW_PREFERENCES_KEY,
        { userId: 'u2' },
        member('u2')
      )
    ).toMatchObject({ value: {}, source: 'default' })
    expect(bump).not.toHaveBeenCalled()
  })
  it('forbids reading another user’s settings and hides user rows otherwise', async () => {
    store.push({
      key: 'test.mode',
      scopeType: 'user',
      scopeId: 'u1',
      locked: false,
      value: 'b',
      revision: 1,
    })
    const forbidden = await service.list(
      'o1',
      { userId: 'u1' },
      member('u2'),
      defs
    )
    expect(isError(forbidden) && forbidden.code).toBe(
      'projects/preference-forbidden'
    )
    const anon = await service.retrieve(
      'o1',
      'test.mode',
      {},
      member('u1'),
      defs
    )
    expect(anon).toMatchObject({ source: 'default', value: 'a' })
    const own = await service.retrieve(
      'o1',
      'test.mode',
      { userId: 'u1' },
      member('u1'),
      defs
    )
    expect(own).toMatchObject({ source: 'user', value: 'b' })
  })
  it('rejects unknown keys in a keyed list', async () => {
    const r = await service.list('o1', { keys: ['nope'] }, service_, defs)
    expect(isError(r) && r.code).toBe('projects/preference-unknown')
  })
  it('returns only agent-visible preferences, and [] on failure', async () => {
    const r = await service.agentPreferences('o1', undefined, defs)
    expect(r.map((p) => p.key)).toEqual(['test.visible'])
    listValues.mockRejectedValueOnce(new Error('db'))
    expect(await service.agentPreferences('o1', undefined, defs)).toEqual([])
  })
  it('lists the definitions with a JSON schema', () => {
    const all = service.definitions()
    expect(all.map((definition) => definition.key).sort())
      .toEqual(preferenceDefinitions.map((definition) => definition.key).sort())
    expect(all.find((item) => item.key === 'delegation.access.organization')?.jsonSchema)
      .toMatchObject({ enum: ['standard', 'trusted'] })
    expect(all).toContainEqual(
      expect.objectContaining({
        key: VIEW_PREFERENCES_KEY,
        jsonSchema: expect.any(Object),
      })
    )
    for (const d of all)
      expect(d.jsonSchema === null || typeof d.jsonSchema === 'object').toBe(
        true
      )
  })
  it('includes an extension definition passed through the test seam', () => {
    const fake = definePreference({
      key: 'extension.test_seam',
      description: 'Extension setting seam test.',
      scopes: ['organization'],
      schema: z.string(),
      default: 'seam',
      group: 'planning',
      label: 'Extension Test Seam',
      enforced: false,
      agentVisible: true,
      agentLabel: 'test-seam',
    })
    const definitionsWithFake = allPreferenceDefinitions([fake])
    const result = service.definitions(definitionsWithFake)
    expect(result.some((d) => d.key === 'extension.test_seam')).toBe(true)
    const entry = result.find((d) => d.key === 'extension.test_seam')
    expect(entry).toMatchObject({
      key: 'extension.test_seam',
      description: 'Extension setting seam test.',
      label: 'Extension Test Seam',
      agentLabel: 'test-seam',
      agentVisible: true,
      default: 'seam',
    })
  })

  describe('applyProfile', () => {
    it('writes three organization rows for detailed-engineering; second run skips all three; unknown profile returns error', async () => {
      const first = await service.applyProfile('o1', 'detailed-engineering')
      expect(isError(first)).toBe(false)
      expect(first).toEqual({
        applied: ['plans.detailLevel', 'briefs.detailLevel', 'reports.style'],
        skipped: [],
      })
      expect(store.filter((r) => r.scopeType === 'organization')).toHaveLength(
        3
      )

      const second = await service.applyProfile('o1', 'detailed-engineering')
      expect(second).toEqual({
        applied: [],
        skipped: ['plans.detailLevel', 'briefs.detailLevel', 'reports.style'],
      })
      expect(store.filter((r) => r.scopeType === 'organization')).toHaveLength(
        3
      )

      const unknown = await service.applyProfile('o1', 'unknown-profile')
      expect(isError(unknown) && unknown.code).toBe(
        'projects/preference-profile-unknown'
      )
    })

    it('standard profile returns empty applied and skipped', async () => {
      const result = await service.applyProfile('o1', 'standard')
      expect(result).toEqual({ applied: [], skipped: [] })
    })
  })

  describe('edition locks', () => {
    it('list reports source: "edition"', async () => {
      setProvidersForTest({
        preferencePolicy: {
          profileFor: vi.fn().mockResolvedValue('standard'),
          locks: vi.fn().mockResolvedValue([{ key: 'test.mode', value: 'b' }]),
        },
      })
      const results = await service.list('o1', {}, service_, defs)
      expect(Array.isArray(results)).toBe(true)
      const found = (results as Array<Record<string, unknown>>).find(
        (p) => p.key === 'test.mode'
      )
      expect(found).toMatchObject({
        source: 'edition',
        value: 'b',
        lockedBy: 'edition',
        revision: null,
      })
    })

    it('set on a locked key is refused with lockedBy: "edition"', async () => {
      setProvidersForTest({
        preferencePolicy: {
          profileFor: vi.fn().mockResolvedValue('standard'),
          locks: vi.fn().mockResolvedValue([{ key: 'test.mode', value: 'b' }]),
        },
      })
      const result = await service.set(
        'o1',
        'test.mode',
        org('a'),
        service_,
        defs
      )
      expect(isError(result)).toBe(true)
      if (isError(result)) {
        expect(result.code).toBe('projects/preference-locked')
        expect(result.details).toEqual({ lockedBy: 'edition' })
      }
    })

    it('clear on a locked key is refused with lockedBy: "edition"', async () => {
      setProvidersForTest({
        preferencePolicy: {
          profileFor: vi.fn().mockResolvedValue('standard'),
          locks: vi.fn().mockResolvedValue([{ key: 'test.mode', value: 'b' }]),
        },
      })
      const result = await service.clear(
        'o1',
        'test.mode',
        { scopeType: 'organization', scopeId: 'o1' },
        service_,
        defs
      )
      expect(isError(result)).toBe(true)
      if (isError(result)) {
        expect(result.code).toBe('projects/preference-locked')
        expect(result.details).toEqual({ lockedBy: 'edition' })
      }
    })

    it('a provider error is treated as no locks', async () => {
      setProvidersForTest({
        preferencePolicy: {
          profileFor: vi.fn().mockResolvedValue('standard'),
          locks: vi.fn().mockRejectedValue(new Error('locks unavailable')),
        },
      })
      const listRes = await service.list('o1', {}, service_, defs)
      expect(Array.isArray(listRes)).toBe(true)
      const found = (listRes as Array<Record<string, unknown>>).find(
        (p) => p.key === 'test.mode'
      )
      expect(found).toMatchObject({
        source: 'default',
        value: 'a',
        lockedBy: null,
      })

      const setRes = await service.set(
        'o1',
        'test.mode',
        org('b'),
        service_,
        defs
      )
      expect(isError(setRes)).toBe(false)
      expect(setRes).toMatchObject({
        value: 'b',
        scopeType: 'organization',
      })
    })

    it('retrieve, agentPreferences and resolveForProject respect edition locks', async () => {
      setProvidersForTest({
        preferencePolicy: {
          profileFor: vi.fn().mockResolvedValue('standard'),
          locks: vi.fn().mockResolvedValue([
            { key: 'test.mode', value: 'b' },
            { key: 'test.visible', value: 'edition_visible' },
          ]),
        },
      })
      const retrieved = await service.retrieve(
        'o1',
        'test.mode',
        {},
        service_,
        defs
      )
      expect(retrieved).toMatchObject({
        source: 'edition',
        value: 'b',
        lockedBy: 'edition',
      })

      const agent = await service.agentPreferences('o1', undefined, defs)
      expect(agent).toHaveLength(1)
      expect(agent[0]).toMatchObject({
        key: 'test.visible',
        source: 'edition',
        value: 'edition_visible',
        lockedBy: 'edition',
      })

      const proj = await service.resolveForProject(
        'o1',
        'prj_in',
        ['test.mode'],
        defs
      )
      expect(proj).toHaveLength(1)
      expect(proj[0]).toMatchObject({
        key: 'test.mode',
        source: 'edition',
        value: 'b',
        lockedBy: 'edition',
      })
    })
  })
})
