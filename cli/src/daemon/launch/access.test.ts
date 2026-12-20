import { afterEach, describe, expect, it, vi } from 'vitest'

import type { InstallRoute } from '../launch-target.js'
import {
  accessWarnings,
  resolveLaunchAccess,
  resolveLaunchCapabilities,
} from './access.js'

const ok = <T>(data: T) => ({ data, error: null })
const route = (access?: string) =>
  ({ harness: 'codex', access }) as unknown as InstallRoute
const prefs = (rows: { key: string; value: unknown }[]) => ({
  preferences: { list: async () => ok(rows) },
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
    expect(result.ok && result.permitted).toHaveLength(1)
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
    expect(
      await resolveLaunchCapabilities({} as never, 'exec', false)
    ).toEqual({})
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
      error: 'The launcher credential does not authorize this delegation.',
    })
  })
})
