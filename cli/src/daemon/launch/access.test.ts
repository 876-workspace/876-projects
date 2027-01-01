import { afterEach, describe, expect, it, vi } from 'vitest'

import type { InstallRoute } from '../launch-target.js'
import {
  accessWarnings,
  resolveLaunchAccess,
  resolveLaunchCapabilities,
  resolveLaunchRouteAccess,
} from './access.js'

const ok = <T>(data: T) => ({ data, error: null })
const route = (access?: string) =>
  ({ harness: 'codex', access }) as unknown as InstallRoute
const prefs = (rows: { key: string; value: unknown }[]) => ({
  preferences: { list: async () => ok({ preferences: rows, unknownKeys: [] }) },
})

describe('resolveLaunchAccess', () => {
  it('permits candidates under a verified policy', async () => {
    const result = await resolveLaunchAccess(
      prefs([
        { key: 'delegation.access.organization', value: 'trusted' },
      ]) as never,
      'org',
      null,
      [{ name: 'a', route: route('trusted') }],
      'a'
    )
    expect(result).toMatchObject({ ok: true, unverified: null })
    expect(result.ok && result.route).toEqual(route('trusted'))
    expect(result.ok && result.permitted).toHaveLength(1)
  })

  it('selects the named candidate after policy clamping', async () => {
    const result = await resolveLaunchAccess(
      prefs([
        { key: 'delegation.access.organization', value: 'standard' },
      ]) as never,
      'org',
      null,
      [
        { name: 'a', route: route('trusted') },
        { name: 'b', route: route('trusted') },
      ],
      'b'
    )
    expect(result).toMatchObject({
      ok: true,
      route: { access: 'standard' },
      permitted: [
        { name: 'a', route: { access: 'standard' } },
        { name: 'b', route: { access: 'standard' } },
      ],
    })
  })

  it('refuses when the policy is unverified and the route sets no access', async () => {
    const result = await resolveLaunchAccess(
      {
        preferences: {
          list: async () => ({ data: null, error: { message: 'down' } }),
        },
      } as never,
      'org',
      null,
      [{ name: 'a', route: route(undefined) }],
      'a'
    )
    expect(result).toMatchObject({ ok: false, code: 'access-unverified' })
  })
})

describe('resolveLaunchRouteAccess', () => {
  it('re-resolves the selected candidate for one T3 launch', async () => {
    const selected = route('trusted')
    const result = await resolveLaunchRouteAccess({
      projects: prefs([
        { key: 'delegation.access.organization', value: 'standard' },
      ]) as never,
      organizationId: 'org',
      initiatingUser: null,
      routeName: 'remote',
      route: selected,
      candidates: [
        { name: 'other', route: route('trusted') },
        { name: 'remote', route: selected },
      ],
    })
    expect(result).toEqual({
      ok: true,
      name: 'remote',
      route: { ...selected, access: 'standard' },
      unverified: null,
    })
  })
})

describe('accessWarnings', () => {
  it('warns for unverified and standard access', () => {
    expect(accessWarnings(route('trusted'), null)).toEqual([])
    const warnings = accessWarnings(route('standard'), 'it is down')
    expect(warnings).toHaveLength(2)
    expect(warnings[0]).toContain('it is down')
  })
})

describe('resolveLaunchCapabilities', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('returns no authority without a launcher token', async () => {
    vi.stubEnv('PROJECTS_DELEGATION_TOKEN', '')
    expect(await resolveLaunchCapabilities({} as never, 'exec', false)).toEqual(
      {}
    )
  })

  it('refuses a credential that cannot delegate', async () => {
    vi.stubEnv('PROJECTS_DELEGATION_TOKEN', 'tok')
    const api = {
      organizationId: 'org',
      projects: {
        delivery: {
          delegation: {
            verify: async () =>
              ok({
                executionId: 'exec',
                scopeRole: 'worker',
                capabilities: ['execution.report'],
              }),
          },
        },
      },
    }
    expect(
      await resolveLaunchCapabilities(api as never, 'exec', false)
    ).toEqual({
      error: expect.stringContaining('it does not hold execution.delegate'),
    })
  })
})
